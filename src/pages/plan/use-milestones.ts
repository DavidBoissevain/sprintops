import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { AzureDevOpsError, retryOnReset, type AzureDevOpsClient, type Plan } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { defaultMilestonePlan, isRevisionConflict, milestonesUpdate, newMilestonePlan, toMilestones, type Milestone } from './plan-milestones.ts'
import { loadMilestonePlan, saveMilestonePlan, teamKeyOf } from './plan-storage.ts'

export type MilestoneClient = Pick<AzureDevOpsClient, 'plans' | 'plan' | 'updatePlan' | 'createPlan' | 'team' | 'teamKey'>

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// The milestones of the Delivery Plan chosen for this team (David, 2026-12-14).
// A choice made here is kept in the browser; without one, the team's own plan
// is shown. The milestones live in Azure DevOps.
export function useMilestones(client: MilestoneClient) {
  const queryClient = useQueryClient()
  const team = teamKeyOf(client.teamKey)
  const [picked, setPicked] = useState(() => loadMilestonePlan(team))
  const planKey = (id: string | undefined) => ['plan-milestones', 'plan', client.teamKey[0], id]

  const plans = useQuery({
    queryKey: ['plan-milestones', 'list', client.teamKey[0]],
    queryFn: () => retryOnReset(() => client.plans()),
    select: ({ value }) => [...value].sort((a, b) => a.name.localeCompare(b.name)),
  })

  const teamId = useQuery({
    queryKey: ['team-id', ...client.teamKey],
    queryFn: () => retryOnReset(() => client.team()),
    select: ({ id }) => id,
    staleTime: Infinity,
  })

  // Which plans include the team is only in each plan's details, so they are
  // read when nothing was picked and no plan carries the team's own name.
  const ownName = defaultMilestonePlan(plans.data, client.teamKey[1], undefined, undefined)
  const lookAround = picked === undefined && plans.isSuccess && ownName === undefined
  const details = useQueries({
    queries: (plans.data ?? []).map((plan) => ({
      queryKey: planKey(plan.id),
      queryFn: () => retryOnReset(() => client.plan(plan.id)),
      enabled: lookAround,
    })),
    combine: (results) => (results.some((result) => result.isPending) ? undefined : results.map((result) => result.data)),
  })
  const planId = picked === null ? undefined : (picked ?? defaultMilestonePlan(plans.data, client.teamKey[1], teamId.data, details))

  const plan = useQuery({
    queryKey: planKey(planId),
    queryFn: () => retryOnReset(() => client.plan(planId as string)),
    enabled: planId !== undefined,
  })

  // Undefined is "Don't show milestones", kept so the default doesn't come back.
  function choose(id: string | undefined) {
    setPicked(id ?? null)
    saveMilestonePlan(team, id ?? null)
  }

  // One change at a time, each with the revision the last save returned.
  const save = useMutation({
    scope: { id: `plan-milestones/${team}` },
    mutationFn: (milestones: Milestone[]) => {
      const current = queryClient.getQueryData<Plan>(planKey(planId))
      if (!current) throw new Error('The plan is not loaded')
      return client.updatePlan(current.id, milestonesUpdate(current, milestones))
    },
    onMutate: (milestones) => {
      queryClient.setQueryData<Plan>(planKey(planId), (current) => current && { ...current, properties: { ...current.properties, markers: milestonesUpdate(current, milestones).properties.markers } })
    },
    onSuccess: (saved) => queryClient.setQueryData(planKey(saved.id), saved),
    onError: (error) => {
      const conflict = error instanceof AzureDevOpsError && isRevisionConflict(error.detail)
      toasts.add({
        title: 'Could not save the milestone',
        description: conflict ? 'The plan was changed in Azure DevOps in the meantime. Reloading it.' : `${reasonOf(error)} Reloading the plan.`,
      })
      void queryClient.invalidateQueries({ queryKey: planKey(planId) })
    },
  })

  const create = useMutation({
    mutationFn: async () => {
      const { id } = await retryOnReset(() => client.team())
      return client.createPlan(newMilestonePlan(client.teamKey[1], id))
    },
    onSuccess: (created) => {
      queryClient.setQueryData(planKey(created.id), created)
      void queryClient.invalidateQueries({ queryKey: ['plan-milestones', 'list', client.teamKey[0]] })
      choose(created.id)
      toasts.add({ title: `Created "${created.name}"`, description: 'Its milestones show here and under Delivery Plans in Azure DevOps.', timeout: 5000 })
    },
    onError: (error) => toasts.add({ title: 'Could not create a plan', description: reasonOf(error) }),
  })

  return {
    planId,
    plans,
    teamId: teamId.data,
    plan,
    // A chosen plan that is gone or can't be read shows no milestones.
    milestones: toMilestones(plan.data),
    choose,
    save: (milestones: Milestone[]) => save.mutate(milestones),
    create: () => create.mutate(),
    creating: create.isPending,
  }
}

export type Milestones = ReturnType<typeof useMilestones>
