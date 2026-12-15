import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, retryOnReset, type AzureDevOpsClient, type Iteration } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { datedSprints, formatDay, type Sprint } from './plan-layout.ts'
import { existingNode, parentPathOf, sprintNode } from './plan-sprints.ts'

export type SprintClient = Pick<AzureDevOpsClient, 'iterationNode' | 'createIteration' | 'addTeamIteration' | 'teamKey'>

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// Creates an upcoming sprint next to the team's last one and adds it to the team.
// A node with that name that already exists is added as it is. The writes are not
// retried; after a failure, Create again finds a node that was made and adds it.
export function useCreateSprint(client: SprintClient, iterations: Iteration[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['create-sprint', ...client.teamKey],
    mutationFn: async (sprint: Sprint) => {
      const last = datedSprints(iterations).at(-1)?.iteration
      const parent = last ? parentPathOf(last.path) : ''
      const siblings = (await retryOnReset(() => client.iterationNode(parent))).children
      const existing = existingNode(siblings, sprint.name)
      const node = existing ?? (await client.createIteration(parent, sprintNode(sprint)))
      await client.addTeamIteration(node.identifier)
      return { node, existed: !!existing }
    },
    onSuccess: ({ node, existed }, sprint) =>
      toasts.add({
        title: existed ? `Added "${node.name}" to the team` : `Created "${node.name}"`,
        description: existed
          ? 'A sprint with this name already existed in Azure DevOps, so the team now uses that one, with its own dates.'
          : `${formatDay(sprint.start)} – ${formatDay(sprint.end)}, in Azure DevOps and in this team's sprints.`,
        timeout: 5000,
      }),
    onError: (error, sprint) => toasts.add({ title: `Could not create "${sprint.name}"`, description: reasonOf(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['iterations', ...client.teamKey] }),
  })
}
