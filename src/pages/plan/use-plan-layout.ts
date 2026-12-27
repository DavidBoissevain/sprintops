import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { getSession } from '../../lib/host.ts'
import type { PlanColour } from './plan-colours.ts'
import { emptyPlan } from './plan-document.ts'
import type { Allocation } from './plan-layout.ts'
import { teamKeyOf } from './plan-storage.ts'
import { localPlanStore, sharedPlanStore } from './plan-store.ts'
import { createPlanSync } from './plan-sync.ts'

export type PlanLayoutClient = Pick<AzureDevOpsClient, 'team' | 'teamKey'>

// The rows and shares as they were before a drop, which an undo puts back (D98). It has
// every row, but only the shares of the bars the drop moved: undefined for a bar without any.
export interface PlanLayoutBefore {
  team: string
  rows: Record<number, number>
  allocations: Record<number, Allocation | undefined>
}

function withShares(allocations: Record<number, Allocation>, before: PlanLayoutBefore['allocations']): Record<number, Allocation> {
  const merged = { ...allocations, ...before }
  return Object.fromEntries(Object.entries(merged).filter((entry): entry is [string, Allocation] => entry[1] !== undefined))
}

export const teamIdQuery = (client: PlanLayoutClient) =>
  queryOptions({
    queryKey: ['team-id', ...client.teamKey],
    queryFn: () => retryOnReset(() => client.team()),
    staleTime: Infinity,
  })

export const planLayoutKey = (client: Pick<AzureDevOpsClient, 'teamKey'>) => ['plan-layout', ...client.teamKey]

// Each bar's row, colour and share per sprint, and the plan whose milestones show. Inside
// Azure DevOps the team shares them (D100), otherwise this browser keeps them. App holds
// them, so Ctrl+Z puts them back from any page.
export function usePlanLayout(client: PlanLayoutClient, enabled: boolean) {
  const queryClient = useQueryClient()
  const [sync] = useState(() => createPlanSync(queryClient))
  const team = teamKeyOf(client.teamKey)
  const key = planLayoutKey(client)

  const query = useQuery({
    queryKey: key,
    queryFn: () => {
      const { documents } = getSession()
      const teamId = async () => (await queryClient.fetchQuery(teamIdQuery(client))).id
      return sync.load(team, key, documents ? sharedPlanStore(documents, teamId, team) : localPlanStore(team))
    },
    enabled,
  })
  const { rows, allocations, colours, milestonePlan } = query.data ?? emptyPlan

  return {
    team,
    loaded: query.data !== undefined,
    error: query.error,
    rows,
    allocations,
    colours,
    milestonePlan,
    changeRows: (next: Record<number, number>) => sync.update(team, (plan) => ({ ...plan, rows: next })),
    changeAllocations: (next: Record<number, Allocation>) => sync.update(team, (plan) => ({ ...plan, allocations: next })),
    changePercent: (id: number, sprint: string, percent: number | undefined) =>
      sync.update(team, (plan) => {
        const { [sprint]: _, ...rest } = plan.allocations[id] ?? {}
        return { ...plan, allocations: { ...plan.allocations, [id]: percent === undefined ? rest : { ...rest, [sprint]: percent } } }
      }),
    changeColours: (ids: number[], colour: PlanColour) =>
      sync.update(team, (plan) => ({ ...plan, colours: { ...plan.colours, ...Object.fromEntries(ids.map((id) => [id, colour])) } })),
    // Null is "Don't show milestones", kept so the default doesn't come back.
    chooseMilestonePlan: (id: string | null) => sync.update(team, (plan) => ({ ...plan, milestonePlan: id })),
    restore: (before: PlanLayoutBefore) =>
      sync.update(before.team, (plan) => ({ ...plan, rows: before.rows, allocations: withShares(plan.allocations, before.allocations) })),
  }
}

export type PlanLayout = ReturnType<typeof usePlanLayout>
