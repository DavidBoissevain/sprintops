import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient, type WorkItem } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import type { Backlog } from '../backlog-api.ts'
import { applyEdit, applyToWorkItem, fieldPatch, type ItemEdit } from '../edit/item-edits.ts'

// Each field saves as soon as it changes. Edits to one item run one at a time,
// so each sends the `rev` the previous save returned. A failed write isn't
// retried: the reload afterwards shows what Azure DevOps really holds.
export function useEditItem(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>, id: number) {
  const queryClient = useQueryClient()
  const itemKey = ['work-item', id]
  const backlogKey = ['backlog', ...client.teamKey]
  const mutationKey = ['edit-item', id]

  return useMutation({
    mutationKey,
    scope: { id: `edit-item-${id}` },
    mutationFn: (edit: ItemEdit) => {
      const rev = queryClient.getQueryData<WorkItem>(itemKey)?.rev
      if (rev === undefined) throw new Error('The item has not loaded yet')
      return client.updateWorkItem(id, fieldPatch(rev, edit))
    },
    onMutate: async (edit) => {
      await Promise.all([queryClient.cancelQueries({ queryKey: itemKey }), queryClient.cancelQueries({ queryKey: backlogKey })])
      queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && applyToWorkItem(workItem, edit))
      queryClient.setQueryData<Backlog>(backlogKey, (backlog) => backlog && { ...backlog, tree: applyEdit(backlog.tree, id, edit) })
    },
    // Only the new `rev` is taken, so a later edit still waiting keeps its value on screen.
    onSuccess: (saved) => {
      queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && { ...workItem, rev: saved.rev })
    },
    onError: (error) => {
      const conflict = error instanceof AzureDevOpsError && error.status === 412
      const reason = conflict
        ? 'Someone changed this item in Azure DevOps in the meantime.'
        : error instanceof AzureDevOpsError
          ? (error.detail ?? error.message)
          : error.message
      toasts.add({ title: 'Could not save the change', description: `${reason} Reloading to show what was saved.` })
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) > 1) return undefined
      // Every team's backlog and taskboard, since the item can show in another team too.
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: itemKey }),
        queryClient.invalidateQueries({ queryKey: ['backlog'] }),
        queryClient.invalidateQueries({ queryKey: ['taskboard'] }),
      ])
    },
  })
}
