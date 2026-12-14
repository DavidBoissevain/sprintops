import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import type { Backlog } from './backlog-api.ts'
import { bulkPatch, type ItemChange } from './bulk-edits.ts'
import { applyEdit } from './item-edits.ts'

const mutationKey = ['edit-items']

// A failed `test` comes back as 412, or as its VS403351 message.
const isConflict = (error: unknown) =>
  error instanceof AzureDevOpsError && (error.status === 412 || /VS403351/.test(`${error.detail ?? ''} ${error.message}`))

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// One field on several items, from the right-click menu. Each item is its own
// PATCH, sent together and never retried (D54). The rows change at once, and a
// failure on some items shows one toast; the reload then shows what was saved.
export function useEditItems(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]

  return useMutation({
    mutationKey,
    mutationFn: async (changes: ItemChange[]) => {
      const results = await Promise.allSettled(changes.map((change) => client.updateWorkItem(change.node.id, bulkPatch(change))))
      return results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []))
    },
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: backlogKey })
      queryClient.setQueryData<Backlog>(
        backlogKey,
        (backlog) => backlog && { ...backlog, tree: changes.reduce((tree, { node, edit }) => applyEdit(tree, node.id, edit), backlog.tree) },
      )
    },
    onSuccess: (failures, changes) => {
      if (failures.length === 0) return
      const title = changes.length === 1 ? 'Could not save the change' : `Could not change ${failures.length} of ${changes.length} items`
      const reason = failures.every(isConflict)
        ? 'Someone changed this field in Azure DevOps in the meantime.'
        : reasonOf(failures.find((failure) => !isConflict(failure)))
      toasts.add({ title, description: `${reason} Reloading to show what was saved.` })
    },
    onError: (error) => {
      toasts.add({ title: 'Could not save the change', description: `${reasonOf(error)} Reloading to show what was saved.` })
    },
    onSettled: (_failures, _error, changes) => {
      // An open dialog reloads too, so its next edit sends the new `rev`.
      const items = changes.map(({ node }) => queryClient.invalidateQueries({ queryKey: ['work-item', node.id] }))
      if (queryClient.isMutating({ mutationKey }) > 1) return Promise.all(items)
      // Every team's backlog, since the items can show in another team too.
      return Promise.all([...items, queryClient.invalidateQueries({ queryKey: ['backlog'] })])
    },
  })
}
