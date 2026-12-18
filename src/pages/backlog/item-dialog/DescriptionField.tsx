import { Component, lazy, Suspense, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { animateHeight } from '../../../lib/animate-height.ts'
import { Empty, Failure, TextSkeleton } from './DialogParts.tsx'
import { RichText } from './RichText.tsx'

// Tiptap loads on the first edit, so reading an item doesn't pay for it.
const DescriptionEditor = lazy(() => import('./DescriptionEditor.tsx'))

// A failure in the editor, or in loading it, shows in place of a white page.
class EditorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-start gap-2">
        <Failure>Could not open the editor: {this.state.error.message}</Failure>
        <Button variant="outline" size="sm" onClick={this.props.onClose}>
          Back to the description
        </Button>
      </div>
    )
  }
}

interface SaveCallbacks {
  onSuccess: () => void
  onError: () => void
}

// Opens on a click on the text, but not on a link, or after selecting text to copy.
// Save and Cancel, unlike the other fields: a description takes a while to write.
export function DescriptionField({
  description,
  editable,
  loadAttachment,
  onSave,
  onDirtyChange,
}: {
  description: string | undefined
  editable: boolean
  loadAttachment: (url: string) => Promise<Blob>
  onSave: (html: string | undefined, callbacks: SaveCallbacks) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  // `start` is the description as editing began, to spot an edit made in DevOps meanwhile.
  // `height` is the description's height as shown, for the editor to grow from.
  const [editing, setEditing] = useState<{ start: string | undefined; caret?: { x: number; y: number }; height?: number }>()
  const [saving, setSaving] = useState(false)
  // Set once the conflict has been shown: saving again replaces the other edit.
  const [conflict, setConflict] = useState(false)
  // The description or the editor, whichever shows, for the other to grow or shrink from.
  const fieldRef = useRef<HTMLDivElement>(null)
  // The editor's height as it closed, for the description to shrink from.
  const shrinkFrom = useRef<number>(undefined)

  function start(caret?: { x: number; y: number }) {
    shrinkFrom.current = undefined
    setEditing({ start: description, caret, height: fieldRef.current?.offsetHeight })
  }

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
    if ((event.target as Element).closest('a[href]')) return
    if (window.getSelection()?.isCollapsed === false) return
    start({ x: event.clientX, y: event.clientY })
  }

  // Before the first paint of the description, so the editor's room never flashes away.
  useLayoutEffect(() => {
    if (!editing && fieldRef.current && shrinkFrom.current !== undefined) return animateHeight(fieldRef.current, shrinkFrom.current)
  }, [editing])

  if (editing) {
    return (
      <div ref={fieldRef}>
        <EditorBoundary onClose={close}>
          <Suspense fallback={<TextSkeleton />}>
            <DescriptionEditor
              html={editing.start}
              loadAttachment={loadAttachment}
              caret={editing.caret}
              growFrom={editing.height}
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
          </Suspense>
        </EditorBoundary>
      </div>
    )
  }

  return (
    <div ref={fieldRef}>
      {editable && (
        <Button variant="outline" size="xs" onClick={() => start()} className="sr-only focus-visible:not-sr-only focus-visible:mb-2">
          Edit description
        </Button>
      )}
      <div onClick={editable ? onViewClick : undefined} className={cn('-mx-2 rounded-md px-2 py-1', editable && 'cursor-text hover:bg-muted')}>
        {description ? <RichText html={description} loadAttachment={loadAttachment} /> : <Empty>No description</Empty>}
      </div>
    </div>
  )
}
