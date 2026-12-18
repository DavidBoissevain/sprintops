import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { bulkPatch, changesFor } from '../backlog/edit/bulk-edits.ts'
import { stateField } from '../backlog/edit/item-edits.ts'
import { taskboardKey } from './taskboard-api.ts'
import { applyTaskMove, asNode, stateForColumn, type Board, type BoardTask, type TaskPlace } from './taskboard-logic.ts'
import { boardWriteKey, isConflict } from './use-edit-board.ts'

export interface TaskMove {
  task: BoardTask
  // The column's id, as the board keeps it.
  column: string
  // Dropped above or below another card: where it goes among its parent's tasks.
  place?: TaskPlace
}

// A card dragged to another column, or above or below another card. It moves at once.
// Azure DevOps only moves a task between columns of its current state, so a column
// with another state gets that state saved first, `test`ing the state the card showed,
// as the state picker does. Then the task goes in the exact column, which matters when
// two columns share a state. Last, a place is saved as the task's order under its
// parent. No write is retried (D35); the reload afterwards shows where it is.
export function useMoveTask(
  client: Pick<AzureDevOpsClient, 'moveToTaskboardColumn' | 'updateWorkItem' | 'reorder' | 'teamKey'>,
  iterationId: string | undefined,
) {
  const queryClient = useQueryClient()
  const boardKey = taskboardKey(client, iterationId)

  return useMutation({
    mutationKey: boardWriteKey,
    // `task` is the card as it was before the drag.
    mutationFn: async ({ task, column: columnId, place }: TaskMove) => {
      const board = queryClient.getQueryData<Board>(boardKey)
      const column = board?.columns.find((candidate) => candidate.id === columnId)
      if (!iterationId || !board || !column) throw new Error('The column is no longer on the board.')
      if (column.id !== task.column) {
        const [change] = changesFor([asNode(task, board.effortField)], stateField, () => stateForColumn(task, column))
        if (change) await client.updateWorkItem(task.id, bulkPatch(change))
        await client.moveToTaskboardColumn(iterationId, task.id, column.name)
      }
      if (place) await client.reorder({ ids: [task.id], parentId: task.parent ?? 0, ...place })
    },
    onMutate: async ({ task, column, place }) => {
      await queryClient.cancelQueries({ queryKey: boardKey })
      queryClient.setQueryData<Board>(boardKey, (board) => board && applyTaskMove(board, task.id, column, place))
    },
    onError: (error) => {
      const reason = isConflict(error) ? 'Someone changed its state in Azure DevOps in the meantime.' : reasonOf(error)
      toasts.add({ title: 'Could not move the task', description: `${reason} Reloading to show what was saved.` })
    },
    onSettled: (_saved, _error, { task }) => {
      // An open dialog reloads too, so it shows the new state.
      const item = queryClient.invalidateQueries({ queryKey: ['work-item', task.id] })
      // While another write to the board is still saving, a reload would undo its change on screen.
      if (queryClient.isMutating({ mutationKey: boardWriteKey }) > 1) return item
      return Promise.all([
        item,
        queryClient.invalidateQueries({ queryKey: taskboardKey(client) }),
        queryClient.invalidateQueries({ queryKey: ['backlog'] }),
      ])
    },
  })
}
