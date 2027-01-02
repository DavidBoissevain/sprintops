import { Pencil, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PersonAvatar } from '@/components/person/Person'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { animateHeight } from '../../../lib/animate-height.ts'
import type { WorkItemComment } from '../../../lib/azure-devops.ts'
import { firstNameFirst, formatDate } from '../../../lib/presentation.ts'
import type { ItemClient } from './item-details.ts'
import { LazyEditor } from './LazyEditor.tsx'
import type { MentionPerson } from './mentions.ts'
import { RichText } from './RichText.tsx'
import { commentHtml, useDeleteComment, useEditComment } from './use-comments.ts'

// A posted comment. Your own can be edited and deleted, with buttons that show when you
// point at it, and always on a touch screen.
export function CommentItem({
  comment,
  id,
  client,
  isMine,
  people,
  onFiles,
  onDirtyChange,
  onDeleted,
}: {
  comment: WorkItemComment
  // The item's id.
  id: number
  client: ItemClient
  isMine: boolean
  people: MentionPerson[]
  onFiles: (files: File[]) => void
  onDirtyChange: (dirty: boolean) => void
  onDeleted: () => void
}) {
  const html = commentHtml(comment)
  const edit = useEditComment(client, id, comment.id)
  const remove = useDeleteComment(client, id, comment.id)
  // `start` is the comment as editing began, to spot an edit made in DevOps meanwhile.
  const [editing, setEditing] = useState<{ start: string }>()
  // Set once the conflict has been shown: saving again replaces the other edit.
  const [conflict, setConflict] = useState(false)
  const [asking, setAsking] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  // The height before the editor opened or closed, to slide from.
  const slideFrom = useRef<number>(undefined)

  function start() {
    slideFrom.current = body.current?.offsetHeight
    setEditing({ start: html })
  }

  function close() {
    slideFrom.current = body.current?.offsetHeight
    setEditing(undefined)
    setConflict(false)
    onDirtyChange(false)
  }

  useLayoutEffect(() => {
    if (body.current && slideFrom.current !== undefined) return animateHeight(body.current, slideFrom.current)
  }, [editing])

  function save(next: string | undefined) {
    if (next === undefined) return
    if (!conflict && html !== editing?.start) {
      setConflict(true)
      return
    }
    edit.mutate(next, { onSuccess: close })
  }

  const text = <RichText html={html} loadAttachment={client.attachment} />

  return (
    <li className={cn('group/comment flex gap-2.5', remove.isPending && 'opacity-50')}>
      <PersonAvatar name={comment.createdBy.displayName} imageUrl={comment.createdBy.imageUrl} className="data-[size=sm]:size-5.5" />
      <div className="min-w-0 flex-1">
        <div className="relative">
          <p>
            <span className="font-medium">{firstNameFirst(comment.createdBy.displayName)}</span>{' '}
            <span className="text-muted-foreground">{formatDate(comment.createdDate)}</span>
          </p>
          {isMine && !editing && !remove.isPending && (
            <span className="absolute -top-0.5 right-0 flex opacity-0 group-hover/comment:opacity-100 group-has-focus-visible/comment:opacity-100 pointer-coarse:opacity-100">
              <Button variant="ghost" size="icon-xs" aria-label="Edit comment" title="Edit" className="text-muted-foreground" onClick={start}>
                <Pencil className="size-3.5" />
              </Button>
              <Button variant="ghost" size="icon-xs" aria-label="Delete comment" title="Delete" className="text-muted-foreground" onClick={() => setAsking(true)}>
                <Trash2 className="size-3.5" />
              </Button>
            </span>
          )}
        </div>
        <div ref={body}>
          {editing ? (
            <LazyEditor
              fallback={text}
              html={editing.start}
              label="Edit comment"
              placeholder="Add a comment…"
              submitLabel="Save"
              savingLabel="Saving…"
              required
              frameClassName="-mx-2 mt-1 px-2 pt-1"
              people={people}
              loadAttachment={client.attachment}
              uploadAttachment={client.uploadAttachment}
              onFiles={onFiles}
              saving={edit.isPending}
              notice={
                conflict && (
                  <p role="alert" className="mt-2 text-destructive">
                    This comment was changed in Azure DevOps while you were editing. Save again to replace it with yours, or Cancel to see the
                    new one.
                  </p>
                )
              }
              onSave={save}
              onCancel={close}
              onDirtyChange={onDirtyChange}
            />
          ) : (
            text
          )}
        </div>
      </div>

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this comment?</AlertDialogTitle>
            <AlertDialogDescription>It goes from Azure DevOps too, and can't be brought back.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(false)
                // Here and not in `mutate`, whose callbacks don't run once the comment has gone.
                remove.mutateAsync(undefined).then(onDeleted, () => {
                  // `onError` has told.
                })
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}
