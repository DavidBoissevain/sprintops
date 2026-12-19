import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { makeTask, taskboardKey, type NewTaskClient } from './taskboard-api.ts'
import { firstTaskOf, pendingTask, settlePendingTask, withoutTasks, withPendingTask, type Board, type BoardTask, type NewTask } from './taskboard-logic.ts'
import { makeTaskKey, otherBoardWrites } from './use-edit-board.ts'

// Temporary ids for cards still being made, below 0 so they never meet a real one.
let lastPendingId = 0

// Makes a task typed on the board. Its card shows at once at the top of the cell,
// with a temporary id; once made, that card takes the real id in place, so it never
// shows twice. Tasks are made one at a time, each going above the one before.
// The reload afterwards shows what Azure DevOps keeps. Never retried (D35).
export function useMakeTask(client: NewTaskClient & Pick<AzureDevOpsClient, 'teamKey'>, iterationId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: makeTaskKey,
    scope: { id: 'make-task' },
    onMutate: async (task: NewTask) => {
      const boardKey = taskboardKey(client, iterationId)
      await queryClient.cancelQueries({ queryKey: boardKey })
      const board = queryClient.getQueryData<Board>(boardKey)
      lastPendingId -= 1
      const pending = board && pendingTask(board, task, lastPendingId)
      if (pending) queryClient.setQueryData<Board>(boardKey, (current) => current && withPendingTask(current, pending))
      return { boardKey, pending }
    },
    // Read when it runs, after the one before has taken its real id.
    mutationFn: (task: NewTask) => {
      const board = queryClient.getQueryData<Board>(taskboardKey(client, iterationId))
      return makeTask(client, task, board?.taskType ?? 'Task', board && firstTaskOf(board, task.item))
    },
    onSuccess: ({ workItem, placementFailure }, _task, context) => {
      const pending: BoardTask | undefined = context?.pending
      if (context && pending) {
        queryClient.setQueryData<Board>(context.boardKey, (board) => board && settlePendingTask(board, pending, workItem.id))
      }
      if (placementFailure) {
        toasts.add({ title: 'Created, but not at the top', description: `${placementFailure} It shows where Azure DevOps put it.` })
      }
    },
    onError: (error, _task, context) => {
      const pending = context?.pending
      if (context && pending) queryClient.setQueryData<Board>(context.boardKey, (board) => board && withoutTasks(board, new Set([pending.id])))
      toasts.add({ title: 'Could not create the task', description: reasonOf(error) })
    },
    // Not awaited: the card is already there, so the next task needn't wait for it.
    onSettled: () => {
      // Every team's backlog, since the task can show in another team too.
      void queryClient.invalidateQueries({ queryKey: ['backlog'] })
      if (!otherBoardWrites(queryClient)) void queryClient.invalidateQueries({ queryKey: taskboardKey(client) })
    },
  })
}
