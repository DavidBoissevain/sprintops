import { useLayoutEffect, useRef, useState } from 'react'
import { PersonAvatar } from '@/components/person/Person'
import { useMe, type MeClient } from '@/components/person/use-me'
import { cn } from '@/lib/utils'
import { animateHeight } from '../../../lib/animate-height.ts'
import { editorButtonsRoom, formatBarRoom } from './DialogParts.tsx'
import { LazyEditor } from './LazyEditor.tsx'
import type { MentionPerson } from './mentions.ts'
import { useAddComment } from './use-comments.ts'
import { useImageDrop, type ImageDrop } from './use-image-drop.ts'
import type { ItemClient } from './item-details.ts'

// Shows only its text until it's clicked, then the description's editor. A comment that
// couldn't be posted stays in the editor.
export function CommentField({
  id,
  client,
  people,
  onFiles,
  onDirtyChange,
}: {
  id: number
  client: ItemClient & MeClient
  people: MentionPerson[]
  // Files that aren't images, dropped here together with one.
  onFiles: (files: File[]) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const { me, photo } = useMe(client)
  const addComment = useAddComment(client, id)
  // The closed field's height, which the editor keeps.
  const [open, setOpen] = useState<{ height?: number; dropped?: ImageDrop }>()
  const fieldRef = useRef<HTMLDivElement>(null)
  const closedRef = useRef<HTMLButtonElement>(null)
  // The editor's height as it closed, for the field to shrink from.
  const shrinkFrom = useRef<number>(undefined)

  const start = (dropped?: ImageDrop) => setOpen({ height: closedRef.current?.offsetHeight, dropped })
  const dropping = useImageDrop(fieldRef, { enabled: !open, onImages: start, onFiles })

  function close() {
    shrinkFrom.current = fieldRef.current?.offsetHeight
    setOpen(undefined)
    onDirtyChange(false)
  }

  useLayoutEffect(() => {
    if (!open && fieldRef.current && shrinkFrom.current !== undefined) return animateHeight(fieldRef.current, shrinkFrom.current)
  }, [open])

  const closed = (
    <>
      <button
        ref={closedRef}
        type="button"
        onClick={() => start()}
        className={cn(
          'block w-full cursor-text! rounded-md px-2 pt-1.5 text-left leading-normal text-muted-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
          dropping && 'ring-2 ring-ring',
        )}
      >
        Add a comment…
        <span className={cn('block', formatBarRoom)} />
      </button>
      <div className={editorButtonsRoom} />
    </>
  )

  return (
    <div className="mb-3 flex gap-2.5">
      <PersonAvatar name={me?.name ?? ''} src={photo} className="mt-1.25 data-[size=sm]:size-5.5" />
      <div ref={fieldRef} className="min-w-0 flex-1">
        {open ? (
          <LazyEditor
            fallback={closed}
            html={undefined}
            label="Comment"
            placeholder="Add a comment…"
            submitLabel="Comment"
            savingLabel="Posting…"
            required
            frameClassName="px-2 pt-1.5"
            people={people}
            loadAttachment={client.attachment}
            uploadAttachment={client.uploadAttachment}
            onFiles={onFiles}
            dropped={open.dropped}
            minHeight={open.height}
            saving={addComment.isPending}
            onSave={(html) => html && addComment.mutate(html, { onSuccess: close })}
            onCancel={close}
            onDirtyChange={onDirtyChange}
          />
        ) : (
          closed
        )}
      </div>
    </div>
  )
}
