import { useQuery } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toItemDetails, type ItemClient } from './item-details.ts'
import { editableStates } from './item-edits.ts'

const settingsStaleTime = 60 * 60 * 1000

// `staleTime: 0` reloads on every opening and on return from the Azure DevOps
// tab, where the item may have been changed, while showing what's cached.
export function useItemDetails(client: ItemClient, id: number, type: string, effortField: string) {
  const details = useQuery({
    queryKey: ['work-item', id],
    queryFn: () => client.workItem(id),
    select: (workItem) => toItemDetails(workItem, effortField),
    staleTime: 0,
  })

  const comments = useQuery({
    queryKey: ['comments', id],
    queryFn: () => client.comments(id),
    select: ({ comments }) => comments,
    staleTime: 0,
  })

  const iterations = useIterations(client)

  // States belong to the project's process, so the key has the project but not the team.
  const states = useQuery({
    queryKey: ['states', client.teamKey[0], type],
    queryFn: () => client.workItemTypeStates(type),
    select: ({ value }) => editableStates(value),
    staleTime: settingsStaleTime,
  })

  return { details, comments, iterations, states }
}

// The team's sprints, for the dialog and the Iteration filter.
export function useIterations(client: Pick<AzureDevOpsClient, 'iterations' | 'teamKey'>, enabled = true) {
  return useQuery({
    queryKey: ['iterations', ...client.teamKey],
    queryFn: () => client.iterations(),
    select: ({ value }) => value,
    staleTime: settingsStaleTime,
    enabled,
  })
}
