import { useMutation, useQueryClient } from '@tanstack/react-query'
import { retryOnReset, type AzureDevOpsClient, type WorkItem, type WorkItemComment } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../backlog-api.ts'

// Posts a comment. That gives the item a new `rev`, which every field edit checks
// (D54), so a comment waits its turn among the item's edits and takes the new `rev`
// over before the next one runs. Not shown until it's posted, and never retried (D35).
export function useAddComment(client: Pick<AzureDevOpsClient, 'addComment' | 'workItem'>, id: number) {
  const queryClient = useQueryClient()
  const itemKey = ['work-item', id]
  const commentsKey = ['comments', id]
  // Shared with `useEditItem`, which reloads the item once nothing is waiting.
  const mutationKey = ['edit-item', id]

  return useMutation({
    mutationKey,
    scope: { id: `edit-item-${id}` },
    mutationFn: (html: string) => client.addComment(id, html),
    onSuccess: async (comment) => {
      // Without the new `rev` the next edit gives a conflict, which reloads the item.
      const saved = await retryOnReset(() => client.workItem(id)).catch(() => undefined)
      await Promise.all([queryClient.cancelQueries({ queryKey: itemKey }), queryClient.cancelQueries({ queryKey: commentsKey })])
      if (saved) queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && { ...workItem, rev: saved.rev })
      queryClient.setQueryData<{ comments: WorkItemComment[] }>(commentsKey, (loaded) => loaded && { ...loaded, comments: [comment, ...loaded.comments] })
    },
    onError: (error) => {
      // A connection that broke off reaches us as a TypeError, and says nothing about the comment.
      const description =
        error instanceof TypeError
          ? 'The connection broke off, so it may have been posted anyway. Check the discussion before you try again.'
          : reasonOf(error)
      toasts.add({ title: 'Could not post the comment', description })
    },
    // Not waited for, so the field closes as soon as the comment shows.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey })
      if (queryClient.isMutating({ mutationKey }) > 1) return
      void queryClient.invalidateQueries({ queryKey: itemKey })
      // For the Changed column.
      void queryClient.invalidateQueries({ queryKey: ['backlog'] })
    },
  })
}
