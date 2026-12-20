import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { MoveConflictError, moveItem, type Backlog, type MoveClient } from '../backlog-api.ts'
import { applyMove, inverseMoves, levelsOf, type BacklogMove, type UndoMove } from './backlog-move.ts'
import type { UndoStack } from '../undo/use-undo.ts'

const mutationKey = ['move-item']

// A drag, or the moves that undo one.
export type MoveRequest = { move: BacklogMove } | { undo: UndoMove[] }

// Moves run one at a time, because each one is placed relative to the last.
// A failed write isn't retried or reversed: it may have landed anyway, so the
// reload afterwards shows what Azure DevOps really holds. A drag can be put
// back with Ctrl+Z (D62), worked out from the tree before it.
export function useMoveItem(client: MoveClient & Pick<AzureDevOpsClient, 'teamKey'>, undo: UndoStack) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]

  return useMutation({
    mutationKey,
    scope: { id: 'move-item' },
    mutationFn: async (request: MoveRequest) => {
      if ('move' in request) return moveItem(client, request.move)
      for (const { move } of request.undo) await moveItem(client, move)
    },
    onMutate: async (request) => {
      await queryClient.cancelQueries({ queryKey: backlogKey })
      const before = queryClient.getQueryData<Backlog>(backlogKey)
      const moves = 'move' in request ? [request.move] : request.undo.map(({ move, treeParent }) => ({ ...move, toParent: treeParent }))
      queryClient.setQueryData<Backlog>(backlogKey, (backlog) => backlog && { ...backlog, tree: moves.reduce(applyMove, backlog.tree) })
      return { inverse: 'move' in request && before ? inverseMoves(before.tree, request.move, levelsOf(before.types)) : [] }
    },
    onSuccess: (_result, request, context) => {
      if ('move' in request) {
        if (context.inverse.length > 0) undo.push({ kind: 'move', moves: context.inverse })
        return
      }
      toasts.add({ title: 'Move undone', timeout: 3000 })
    },
    onError: (error, request) => {
      const reason = error instanceof MoveConflictError ? `${error.message}. ` : ''
      const count = 'move' in request ? request.move.items.length : request.undo.reduce((sum, { move }) => sum + move.items.length, 0)
      const title = 'move' in request ? `Could not move the ${count > 1 ? 'items' : 'item'}` : 'Could not undo the move'
      toasts.add({ title, description: `${reason}Reloading the backlog to show what was saved.` })
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) > 1) return undefined
      // Every team's backlog, since a move in one team can show in another.
      return queryClient.invalidateQueries({ queryKey: ['backlog'] })
    },
  })
}
