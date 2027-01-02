import { useMutation, useQueryClient } from '@tanstack/react-query'
import { retryOnReset, type AzureDevOpsClient, type WorkItem, type WorkItemComment } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../backlog-api.ts'

// What to show of a comment, and to edit. Azure DevOps' `renderedText` loses the address of
// every image in an HTML comment, so that's only for Markdown.
export const commentHtml = ({ format, text, renderedText }: WorkItemComment) => (format === 'markdown' ? renderedText : text)

// Every write to a comment gives the item a new `rev`, which every field edit checks
// (D54), so it waits its turn among the item's edits and takes the new `rev` over before
// the next one runs. Not shown until it's done, and never retried (D35).
function useCommentWrite<Input, Result>({
  client,
  id,
  write,
  apply,
  failure,
  unsure,
}: {
  client: Pick<AzureDevOpsClient, 'workItem'>
  id: number
  write: (input: Input) => Promise<Result>
  // The loaded comments after the write.
  apply: (comments: WorkItemComment[], result: Result, input: Input) => WorkItemComment[]
  // The toast's title.
  failure: string
  // What may have happened when the connection broke off.
  unsure: string
}) {
  const queryClient = useQueryClient()
  const itemKey = ['work-item', id]
  const commentsKey = ['comments', id]
  // Shared with `useEditItem`, which reloads the item once nothing is waiting.
  const mutationKey = ['edit-item', id]

  return useMutation({
    mutationKey,
    scope: { id: `edit-item-${id}` },
    mutationFn: write,
    onSuccess: async (result, input) => {
      // Without the new `rev` the next edit gives a conflict, which reloads the item.
      const saved = await retryOnReset(() => client.workItem(id)).catch(() => undefined)
      await Promise.all([queryClient.cancelQueries({ queryKey: itemKey }), queryClient.cancelQueries({ queryKey: commentsKey })])
      if (saved) queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && { ...workItem, rev: saved.rev })
      queryClient.setQueryData<{ comments: WorkItemComment[] }>(commentsKey, (loaded) => loaded && { ...loaded, comments: apply(loaded.comments, result, input) })
    },
    onError: (error) => {
      // A connection that broke off reaches us as a TypeError, and says nothing about the comment.
      const description =
        error instanceof TypeError ? `The connection broke off, so it may have been ${unsure} anyway. Check the discussion before you try again.` : reasonOf(error)
      toasts.add({ title: failure, description })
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

export const useAddComment = (client: Pick<AzureDevOpsClient, 'addComment' | 'workItem'>, id: number) =>
  useCommentWrite({
    client,
    id,
    write: (html: string) => client.addComment(id, html),
    apply: (comments, added) => [added, ...comments],
    failure: 'Could not post the comment',
    unsure: 'posted',
  })

export const useEditComment = (client: Pick<AzureDevOpsClient, 'updateComment' | 'workItem'>, id: number, commentId: number) =>
  useCommentWrite({
    client,
    id,
    write: (html: string) => client.updateComment(id, commentId, html),
    apply: (comments, saved) => comments.map((comment) => (comment.id === commentId ? saved : comment)),
    failure: 'Could not save the comment',
    unsure: 'saved',
  })

export const useDeleteComment = (client: Pick<AzureDevOpsClient, 'deleteComment' | 'workItem'>, id: number, commentId: number) =>
  useCommentWrite({
    client,
    id,
    write: () => client.deleteComment(id, commentId),
    apply: (comments) => comments.filter((comment) => comment.id !== commentId),
    failure: 'Could not delete the comment',
    unsure: 'deleted',
  })
