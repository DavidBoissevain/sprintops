import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import type { Backlog } from '../backlog-api.ts'
import { bulkPatch, inverseChanges, type ItemChange } from './bulk-edits.ts'
import { applyEdit } from './item-edits.ts'
import type { UndoStack } from '../undo/use-undo.ts'
import { taskboardKey } from '../../taskboard/taskboard-api.ts'
import { applyBoardEdit, type Board } from '../../taskboard/taskboard-logic.ts'

const mutationKey = ['edit-items']

// A failed `test` comes back as 412, or as its VS403351 message.
const isConflict = (error: unknown) =>
  error instanceof AzureDevOpsError && (error.status === 412 || /VS403351/.test(`${error.detail ?? ''} ${error.message}`))

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// `isUndo` marks changes that undo earlier ones, which don't go on the stack again.
export interface EditRequest {
  changes: ItemChange[]
  isUndo?: boolean
}

// One field on several items, from the right-click menu of the backlog or a sprint's
// list. Each item is its own PATCH, sent together and never retried (D54). The rows
// change at once, on the backlog and the team's taskboards, and a
// failure on some items shows one toast; the reload then shows what was saved.
// The items that saved can be put back with Ctrl+Z (D62).
export function useEditItems(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>, undo: UndoStack) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]
  const boardsKey = taskboardKey(client)

  return useMutation({
    mutationKey,
    mutationFn: async ({ changes }: EditRequest) => {
      const results = await Promise.allSettled(changes.map((change) => client.updateWorkItem(change.node.id, bulkPatch(change))))
      return {
        saved: changes.filter((_, index) => results[index].status === 'fulfilled'),
        failures: results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : [])),
      }
    },
    onMutate: async ({ changes }) => {
      await Promise.all([queryClient.cancelQueries({ queryKey: backlogKey }), queryClient.cancelQueries({ queryKey: boardsKey })])
      queryClient.setQueryData<Backlog>(
        backlogKey,
        (backlog) => backlog && { ...backlog, tree: changes.reduce((tree, { node, edit }) => applyEdit(tree, node.id, edit), backlog.tree) },
      )
      queryClient.setQueriesData<Board>(
        { queryKey: boardsKey },
        (board) => board && changes.reduce((next, { node, edit }) => applyBoardEdit(next, node.id, edit), board),
      )
    },
    onSuccess: ({ saved, failures }, { changes, isUndo }) => {
      if (!isUndo && saved.length > 0) undo.push({ kind: 'edit', changes: inverseChanges(saved) })
      if (failures.length === 0) {
        if (isUndo) toasts.add({ title: 'Change undone', timeout: 3000 })
        return
      }
      const verb = isUndo ? 'undo' : 'save'
      const title = changes.length === 1 ? `Could not ${verb} the change` : `Could not ${isUndo ? 'undo' : 'change'} ${failures.length} of ${changes.length} items`
      const reason = failures.every(isConflict)
        ? 'Someone changed this field in Azure DevOps in the meantime.'
        : reasonOf(failures.find((failure) => !isConflict(failure)))
      toasts.add({ title, description: `${reason} Reloading to show what was saved.` })
    },
    onError: (error, { isUndo }) => {
      toasts.add({ title: `Could not ${isUndo ? 'undo' : 'save'} the change`, description: `${reasonOf(error)} Reloading to show what was saved.` })
    },
    onSettled: (_result, _error, { changes }) => {
      // An open dialog reloads too, so its next edit sends the new `rev`.
      const items = changes.map(({ node }) => queryClient.invalidateQueries({ queryKey: ['work-item', node.id] }))
      if (queryClient.isMutating({ mutationKey }) > 1) return Promise.all(items)
      // Every team's backlog, since the items can show in another team too, and this team's taskboards.
      return Promise.all([...items, queryClient.invalidateQueries({ queryKey: ['backlog'] }), queryClient.invalidateQueries({ queryKey: boardsKey })])
    },
  })
}
