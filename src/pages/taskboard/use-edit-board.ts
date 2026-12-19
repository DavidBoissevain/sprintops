import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { bulkPatch, type ItemChange } from '../backlog/edit/bulk-edits.ts'
import { taskboardKey } from './taskboard-api.ts'
import { applyBoardEdit, type Board } from './taskboard-logic.ts'

// Shared by every write to the board (edits and moves), so the reload waits for the last one.
export const boardWriteKey = ['edit-board']
const mutationKey = boardWriteKey
// New tasks typed on the board, shown at once with a temporary id.
export const makeTaskKey = ['make-task']

// Whether another write to the board is still saving, besides the one settling.
// A reload then would undo its change on screen, or drop a card still being made.
export const otherBoardWrites = (queryClient: QueryClient) =>
  queryClient.isMutating({ mutationKey: boardWriteKey }) + queryClient.isMutating({ mutationKey: makeTaskKey }) > 1

// A failed `test` comes back as 412, or as its VS403351 message.
export const isConflict = (error: unknown) =>
  error instanceof AzureDevOpsError && (error.status === 412 || /VS403351/.test(`${error.detail ?? ''} ${error.message}`))

// One field of one card, from the pickers and the hours on the board. The card
// changes at once; the write `test`s the value the card showed, as the backlog's
// right-click edits do, and is never retried. The reload afterwards shows what was saved.
export function useEditBoard(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>, iterationId: string | undefined) {
  const queryClient = useQueryClient()
  const boardKey = taskboardKey(client, iterationId)

  return useMutation({
    mutationKey,
    mutationFn: (change: ItemChange) => client.updateWorkItem(change.node.id, bulkPatch(change)),
    onMutate: async ({ node, edit }) => {
      await queryClient.cancelQueries({ queryKey: boardKey })
      queryClient.setQueryData<Board>(boardKey, (board) => board && applyBoardEdit(board, node.id, edit))
    },
    onError: (error) => {
      const reason = isConflict(error) ? 'Someone changed this field in Azure DevOps in the meantime.' : reasonOf(error)
      toasts.add({ title: 'Could not save the change', description: `${reason} Reloading to show what was saved.` })
    },
    onSettled: (_saved, _error, { node }) => {
      // An open dialog reloads too, so its next edit sends the new `rev`.
      const item = queryClient.invalidateQueries({ queryKey: ['work-item', node.id] })
      if (otherBoardWrites(queryClient)) return item
      return Promise.all([
        item,
        queryClient.invalidateQueries({ queryKey: taskboardKey(client) }),
        // Every team's backlog, since the item can show in another team too.
        queryClient.invalidateQueries({ queryKey: ['backlog'] }),
      ])
    },
  })
}
