import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { sprintsKey, type SprintsData } from './sprints-api.ts'
import { withChanges, type TeamChange } from './sprints-logic.ts'
import { reasonOf } from './use-sprint-writes.ts'

export type TeamAssignClient = Pick<AzureDevOpsClient, 'addTeamIteration' | 'removeTeamIteration' | 'teamKey'>

// Ticks and unticks on Team sprints (D77). The grid shows them at once; they're sent
// one at a time, never retried, and the first failure stops the rest. A sprint taken
// from a team stays in the project with its items.
export function useTeamAssign(client: TeamAssignClient) {
  const queryClient = useQueryClient()
  const key = sprintsKey(client)

  const mutationKey = ['team-assign', ...key]

  return useMutation({
    mutationKey,
    mutationFn: async (changes: TeamChange[]) => {
      for (const [index, change] of changes.entries()) {
        try {
          if (change.on) await client.addTeamIteration(change.id, change.team)
          else await client.removeTeamIteration(change.id, change.team)
        } catch (error) {
          throw Object.assign(new Error(reasonOf(error)), { change, done: index })
        }
      }
    },
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<SprintsData>(key, (data) => data && { ...data, sprints: withChanges(data.sprints, changes) })
    },
    onError: (error: Error & { change?: TeamChange; done?: number }, changes) => {
      const change = error.change
      const title = change
        ? `Could not ${change.on ? 'add' : 'remove'} "${change.name}" ${change.on ? 'to' : 'from'} ${change.team}`
        : 'Could not change the teams'
      const rest = change && changes.length > 1 ? ` ${error.done} of ${changes.length} were saved before it; nothing after it was tried.` : ''
      toasts.add({ title, description: `${error.message}${rest}` })
    },
    // Only after the last of several quick clicks, so an earlier reload doesn't undo
    // the ticks still being sent. Your own team's backlog and plan read its sprints.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) > 1) return
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['iterations', ...client.teamKey] }),
      ])
    },
  })
}
