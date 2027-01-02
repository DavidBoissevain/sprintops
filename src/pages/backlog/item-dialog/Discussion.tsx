import type { UseQueryResult } from '@tanstack/react-query'
import { useRef, type ReactNode } from 'react'
import { useMe } from '@/components/person/use-me'
import type { WorkItemComment } from '../../../lib/azure-devops.ts'
import { reasonOf } from '../backlog-api.ts'
import { CommentItem } from './CommentItem.tsx'
import { Empty, Failure, TextSkeleton } from './DialogParts.tsx'
import type { ItemClient } from './item-details.ts'
import type { MentionPerson } from './mentions.ts'

// Newest first, as in Azure DevOps, with the field for a new comment above them.
export function Discussion({
  id,
  comments,
  client,
  editable,
  people,
  onFiles,
  onDirtyChange,
  children,
}: {
  // The item's id.
  id: number
  comments: UseQueryResult<WorkItemComment[]>
  client: ItemClient
  editable: boolean
  people: MentionPerson[]
  onFiles: (files: File[]) => void
  // Whether a posted comment has unsaved changes.
  onDirtyChange: (dirty: boolean) => void
  // The comment field.
  children?: ReactNode
}) {
  const { me } = useMe(client)
  const section = useRef<HTMLElement>(null)
  // Several comments can be open at once.
  const dirty = useRef(new Set<number>())

  function setDirty(commentId: number, isDirty: boolean) {
    if (isDirty) dirty.current.add(commentId)
    else dirty.current.delete(commentId)
    onDirtyChange(dirty.current.size > 0)
  }

  return (
    <section ref={section} tabIndex={-1} aria-label="Discussion" className="outline-none">
      <h3 className="mt-3 mb-3 font-semibold">Discussion</h3>
      {children}
      {comments.data ? (
        comments.data.length > 0 ? (
          <ol className="flex flex-col gap-3.5">
            {comments.data.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                id={id}
                client={client}
                isMine={editable && me !== undefined && comment.createdBy.id === me.id}
                people={people}
                onFiles={onFiles}
                onDirtyChange={(isDirty) => setDirty(comment.id, isDirty)}
                // The button goes with its comment, and the focus must stay in the dialog.
                onDeleted={() => section.current?.focus({ preventScroll: true })}
              />
            ))}
          </ol>
        ) : (
          <Empty>No comments</Empty>
        )
      ) : comments.isError ? (
        <Failure>Could not load the discussion: {reasonOf(comments.error)}</Failure>
      ) : (
        <TextSkeleton />
      )}
    </section>
  )
}
