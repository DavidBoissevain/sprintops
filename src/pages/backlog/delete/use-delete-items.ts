import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { deleteItems, restoreItems, type Backlog, type ItemFailure, type RestoreClient } from '../backlog-api.ts'
import { withoutItems, type DeletedItem } from './delete-items.ts'
import type { UndoStack } from '../undo/use-undo.ts'
import { taskboardKey } from '../../taskboard/taskboard-api.ts'
import { withoutBoardItems, type Board } from '../../taskboard/taskboard-logic.ts'

const undoTimeout = 10_000

const plural = (count: number) => (count === 1 ? '1 item' : `${count} items`)

function failureToast(title: string, failures: ItemFailure[]) {
  toasts.add({ title, description: `${failures[0].reason} Reloading to show what was saved.` })
}

// Deletes go to the Recycle Bin, never permanently (D61). The rows go at once, from
// the backlog and the team's taskboards, and a toast offers Undo, which restores
// them; Ctrl+Z does the same (D62).
export function useDeleteItems(client: Pick<AzureDevOpsClient, 'deleteWorkItems' | 'teamKey'> & RestoreClient, undo: UndoStack) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]
  const boardsKey = taskboardKey(client)
  // Every team's backlog, since the items can show in another team too, and this team's taskboards.
  const reload = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: ['backlog'] }), queryClient.invalidateQueries({ queryKey: boardsKey })])

  const remove = useMutation({
    mutationKey: ['delete-items'],
    mutationFn: (items: DeletedItem[]) => deleteItems(client, items.map(({ id }) => id)),
    onMutate: async (items) => {
      await Promise.all([queryClient.cancelQueries({ queryKey: backlogKey }), queryClient.cancelQueries({ queryKey: boardsKey })])
      const ids = new Set(items.map(({ id }) => id))
      queryClient.setQueryData<Backlog>(backlogKey, (backlog) => backlog && { ...backlog, tree: withoutItems(backlog.tree, ids, backlog.types) })
      queryClient.setQueriesData<Board>({ queryKey: boardsKey }, (board) => board && withoutBoardItems(board, ids))
    },
    onSuccess: ({ deleted, failures }, items) => {
      const done = new Set(deleted)
      const gone = items.filter(({ id }) => done.has(id))
      if (gone.length > 0) {
        const toastId = `undo-delete-${crypto.randomUUID()}`
        const id = undo.push({ kind: 'delete', items: gone }, toastId)
        const [only] = gone
        toasts.add({
          id: toastId,
          title: gone.length === 1 && only.title ? `Deleted "${only.title}"` : `Deleted ${plural(gone.length)}`,
          description: `${gone.length === 1 ? 'It is' : 'They are'} in the Recycle Bin in Azure DevOps.`,
          timeout: undoTimeout,
          actionProps: { children: 'Undo', onClick: () => undo.undo(id) },
        })
      }
      if (failures.length > 0) {
        failureToast(items.length === 1 ? 'Could not delete the item' : `Could not delete ${failures.length} of ${items.length} items`, failures)
      }
    },
    onError: (error) => {
      toasts.add({ title: 'Could not delete', description: `${error.message} Reloading to show what was saved.` })
    },
    onSettled: reload,
  })

  const restore = useMutation({
    mutationKey: ['restore-items'],
    mutationFn: (items: DeletedItem[]) => restoreItems(client, items),
    onSuccess: (failures, items) => {
      if (failures.length === 0) toasts.add({ title: `Restored ${plural(items.length)}`, timeout: 3000 })
      else failureToast(items.length === 1 ? 'Could not restore the item' : `Could not restore ${failures.length} of ${items.length} items`, failures)
    },
    onError: (error) => {
      toasts.add({ title: 'Could not restore', description: `${error.message} Reloading to show what was saved.` })
    },
    onSettled: reload,
  })

  return { remove, restore }
}
