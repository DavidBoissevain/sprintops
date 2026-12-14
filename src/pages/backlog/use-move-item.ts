import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { MoveConflictError, moveItem, type Backlog, type MoveClient } from './backlog-api.ts'
import { applyMove, type BacklogMove } from './backlog-move.ts'

const mutationKey = ['move-item']

// Moves run one at a time, because each one is placed relative to the last.
// A failed write isn't retried or reversed: it may have landed anyway, so the
// reload afterwards shows what Azure DevOps really holds.
export function useMoveItem(client: MoveClient & Pick<AzureDevOpsClient, 'teamKey'>) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]

  return useMutation({
    mutationKey,
    scope: { id: 'move-item' },
    mutationFn: (move: BacklogMove) => moveItem(client, move),
    onMutate: async (move) => {
      await queryClient.cancelQueries({ queryKey: backlogKey })
      queryClient.setQueryData<Backlog>(backlogKey, (backlog) => backlog && { ...backlog, tree: applyMove(backlog.tree, move) })
    },
    onError: (error, move) => {
      const reason = error instanceof MoveConflictError ? `${error.message}. ` : ''
      const title = move.items.length > 1 ? 'Could not move the items' : 'Could not move the item'
      toasts.add({ title, description: `${reason}Reloading the backlog to show what was saved.` })
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) > 1) return undefined
      // Every team's backlog, since a move in one team can show in another.
      return queryClient.invalidateQueries({ queryKey: ['backlog'] })
    },
  })
}
