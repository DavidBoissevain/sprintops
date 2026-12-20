import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { MoveConflictError, moveItem, type MoveClient } from '../../backlog/backlog-api.ts'
import type { BacklogMove, UndoMove } from '../../backlog/move/backlog-move.ts'
import type { SprintRef } from '../../backlog/undo/undo.ts'
import type { UndoStack } from '../../backlog/undo/use-undo.ts'
import { taskboardKey } from '../taskboard-api.ts'
import type { Board } from '../taskboard-logic.ts'
import { boardWriteKey, otherBoardWrites } from '../use-edit-board.ts'
import { applyListMove, listUndoMoves } from './sprint-list.ts'

// A drag in a sprint's list, or the moves that undo one, on that sprint's board.
export type SprintMoveRequest = { sprint: SprintRef } & ({ move: BacklogMove } | { undo: UndoMove[] })

export type SprintMoveClient = Omit<MoveClient, 'reorder'> & Pick<AzureDevOpsClient, 'teamKey' | 'reorderInSprint'>

// Moves in the sprint list, written as the backlog writes its moves (`moveItem`): a
// task's new parent link first, then one reorder. The reorder is the sprint's
// (`reorderInSprint`), so a Done item moves too. A backlog item is ordered among the
// sprint's items with no parent (`parentId` 0), which sets its backlog priority. Moves
// run one at a time, with the backlog's, as each is placed relative to the last. The
// board changes at once; a failed write isn't retried or reversed, and the reload
// afterwards shows what Azure DevOps holds. Ctrl+Z puts a drag back (D62).
export function useMoveSprintItem(client: SprintMoveClient, undo: UndoStack) {
  const queryClient = useQueryClient()
  const inSprint = (sprint: SprintRef): MoveClient => ({
    ...client,
    reorder: (operation) => client.reorderInSprint(sprint.id, { ...operation, iterationPath: sprint.path }),
  })

  return useMutation({
    mutationKey: boardWriteKey,
    scope: { id: 'move-item' },
    mutationFn: async (request: SprintMoveRequest) => {
      const writer = inSprint(request.sprint)
      if ('move' in request) return moveItem(writer, request.move)
      for (const { move } of request.undo) await moveItem(writer, move)
    },
    onMutate: async (request) => {
      const boardKey = taskboardKey(client, request.sprint.id)
      await queryClient.cancelQueries({ queryKey: boardKey })
      const before = queryClient.getQueryData<Board>(boardKey)
      const moves = 'move' in request ? [request.move] : request.undo.map(({ move }) => move)
      queryClient.setQueryData<Board>(boardKey, (board) => board && moves.reduce(applyListMove, board))
      return { inverse: 'move' in request && before ? listUndoMoves(before, request.move) : [] }
    },
    onSuccess: (_result, request, context) => {
      if ('move' in request) {
        if (context.inverse.length > 0) undo.push({ kind: 'sprint-move', sprint: request.sprint, moves: context.inverse })
        return
      }
      toasts.add({ title: 'Move undone', timeout: 3000 })
    },
    onError: (error, request) => {
      const reason = error instanceof MoveConflictError ? `${error.message}. ` : ''
      const count = 'move' in request ? request.move.items.length : request.undo.reduce((sum, { move }) => sum + move.items.length, 0)
      const title = 'move' in request ? `Could not move the ${count > 1 ? 'items' : 'item'}` : 'Could not undo the move'
      toasts.add({ title, description: `${reason}Reloading to show what was saved.` })
    },
    onSettled: () => {
      if (otherBoardWrites(queryClient)) return undefined
      // The backlog too, since the order of its items changed.
      return Promise.all([queryClient.invalidateQueries({ queryKey: taskboardKey(client) }), queryClient.invalidateQueries({ queryKey: ['backlog'] })])
    },
  })
}
