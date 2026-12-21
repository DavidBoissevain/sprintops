import type { UseQueryResult } from '@tanstack/react-query'
import { PersonAvatar } from '@/components/person/Person'
import type { WorkItemComment } from '../../../lib/azure-devops.ts'
import { firstNameFirst, formatDate } from '../../../lib/presentation.ts'
import { reasonOf } from '../backlog-api.ts'
import { Empty, Failure, TextSkeleton } from './DialogParts.tsx'
import { RichText } from './RichText.tsx'

export function Discussion({
  comments,
  loadAttachment,
}: {
  comments: UseQueryResult<WorkItemComment[]>
  loadAttachment: (url: string) => Promise<Blob>
}) {
  return (
    <>
      <h3 className="mt-7 mb-3 font-semibold">Discussion</h3>
      {comments.data ? (
        comments.data.length > 0 ? (
          <ol className="flex flex-col gap-3.5">
            {comments.data.map((comment) => (
              <li key={comment.id} className="flex gap-2.5">
                <PersonAvatar name={comment.createdBy.displayName} imageUrl={comment.createdBy.imageUrl} className="data-[size=sm]:size-5.5" />
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-medium">{firstNameFirst(comment.createdBy.displayName)}</span>{' '}
                    <span className="text-muted-foreground">{formatDate(comment.createdDate)}</span>
                  </p>
                  <RichText html={comment.renderedText} loadAttachment={loadAttachment} />
                </div>
              </li>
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
    </>
  )
}
