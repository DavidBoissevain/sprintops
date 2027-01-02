import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { animateHeight } from '../../../lib/animate-height.ts'
import { editorButtonsRoom, Empty, formatBarRoom } from './DialogParts.tsx'
import { LazyEditor } from './LazyEditor.tsx'
import type { MentionPerson } from './mentions.ts'
import { RichText } from './RichText.tsx'
import { useImageDrop, type ImageDrop } from './use-image-drop.ts'

interface SaveCallbacks {
  onSuccess: () => void
  onError: () => void
}

// Opens on a click on the text, but not on a link or image, or after selecting text to copy.
// An image dropped on it opens it too.
// Save and Cancel, unlike the other fields: a description takes a while to write.
export function DescriptionField({
  description,
  editable,
  people,
  loadAttachment,
  uploadAttachment,
  onFiles,
  onSave,
  onDirtyChange,
}: {
  description: string | undefined
  editable: boolean
  // Who can be mentioned.
  people: MentionPerson[]
  loadAttachment: (url: string) => Promise<Blob>
  uploadAttachment: AzureDevOpsClient['uploadAttachment']
  // Files that aren't images, dropped here together with one.
  onFiles: (files: File[]) => void
  onSave: (html: string | undefined, callbacks: SaveCallbacks) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  // `start` is the description as editing began, to spot an edit made in DevOps meanwhile.
  // `height` is the description's height as shown, which the editor keeps.
  const [editing, setEditing] = useState<{ start: string | undefined; caret?: { x: number; y: number }; dropped?: ImageDrop; height?: number }>()
  const [saving, setSaving] = useState(false)
  // Set once the conflict has been shown: saving again replaces the other edit.
  const [conflict, setConflict] = useState(false)
  // The description or the editor, whichever shows.
  const fieldRef = useRef<HTMLDivElement>(null)
  const closedRef = useRef<HTMLDivElement>(null)
  // The editor's height as it closed, for the description to shrink from.
  const shrinkFrom = useRef<number>(undefined)

  function start(caret?: { x: number; y: number }, dropped?: ImageDrop) {
    shrinkFrom.current = undefined
    setEditing({ start: description, caret, dropped, height: closedRef.current?.offsetHeight })
  }

  const dropping = useImageDrop(fieldRef, { enabled: editable && !editing, onImages: (drop) => start(drop.point, drop), onFiles })

  function close() {
    shrinkFrom.current = fieldRef.current?.offsetHeight
    setEditing(undefined)
    setSaving(false)
    setConflict(false)
    onDirtyChange(false)
  }

  function save(html: string | undefined) {
    // A reload while editing brings a new `rev`, so the write itself wouldn't fail.
    if (!conflict && description !== editing?.start) {
      setConflict(true)
      return
    }
    setSaving(true)
    onSave(html, { onSuccess: close, onError: () => setSaving(false) })
  }

  function onViewClick(event: MouseEvent<HTMLDivElement>) {
    // A click in the large view of an image, which React passes on to here.
    if (!event.currentTarget.contains(event.target as Node)) return
    if ((event.target as Element).closest('a[href]')) return
    if (window.getSelection()?.isCollapsed === false) return
    start({ x: event.clientX, y: event.clientY })
  }

  // Before the first paint of the description, so the editor's room never flashes away.
  useLayoutEffect(() => {
    if (!editing && fieldRef.current && shrinkFrom.current !== undefined) return animateHeight(fieldRef.current, shrinkFrom.current)
  }, [editing])

  const closed = (
    <>
      <div
        ref={closedRef}
        onClick={editable ? onViewClick : undefined}
        className={cn('-mx-2 rounded-md px-2 pt-1 leading-normal', editable && 'cursor-text hover:bg-muted', dropping && 'ring-2 ring-ring')}
      >
        {description ? <RichText html={description} loadAttachment={loadAttachment} /> : <Empty>No description</Empty>}
        <div className={formatBarRoom} />
      </div>
      <div className={editorButtonsRoom} />
    </>
  )

  if (editing) {
    return (
      <div ref={fieldRef}>
        <LazyEditor
          fallback={closed}
          label="Description"
          placeholder="Add a description…"
          submitLabel="Save"
          savingLabel="Saving…"
          frameClassName="-mx-2 px-2 pt-1"
          people={people}
          html={editing.start}
          loadAttachment={loadAttachment}
          uploadAttachment={uploadAttachment}
          onFiles={onFiles}
          dropped={editing.dropped}
          caret={editing.caret}
          minHeight={editing.height}
          saving={saving}
          notice={
            conflict && (
              <p role="alert" className="mt-2 text-destructive">
                The description was changed in Azure DevOps while you were editing. Save again to replace it with yours, or Cancel to
                see the new one.
              </p>
            )
          }
          onSave={save}
          onCancel={close}
          onDirtyChange={onDirtyChange}
        />
      </div>
    )
  }

  return (
    <div ref={fieldRef} className="relative">
      {editable && (
        <Button variant="outline" size="xs" onClick={() => start()} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-0.5 focus-visible:right-0 focus-visible:z-10">
          Edit description
        </Button>
      )}
      {closed}
    </div>
  )
}
