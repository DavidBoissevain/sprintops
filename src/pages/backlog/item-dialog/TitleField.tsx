import { useRef } from 'react'
import { DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useInlineEdit, useSavedValue } from './inline-edit.ts'

// Where in `within`'s text the pointer is, as a character offset, or undefined if it is outside the text.
function textOffsetAt(within: Element, x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y)
  if (position) return within.contains(position.offsetNode) ? position.offset : undefined
  const range = document.caretRangeFromPoint?.(x, y)
  return range && within.contains(range.startContainer) ? range.startOffset : undefined
}

export function TitleField({ title: loaded, editable, onSave }: { title: string; editable: boolean; onSave: (title: string) => void }) {
  const [title, showSaved] = useSavedValue(loaded)
  // The editor puts the caret where the title was clicked, so a word can be fixed in place.
  const caret = useRef(0)
  const edit = useInlineEdit((draft) => {
    const next = draft.trim()
    if (next && next !== title) {
      showSaved(next)
      onSave(next)
    }
  })
  const heading = 'text-[1.75rem] leading-[1.2] font-semibold tracking-tight'

  if (edit.draft === undefined) {
    return (
      <DialogTitle className={heading}>
        <button
          type="button"
          disabled={!editable}
          onClick={(event) => {
            // A keyboard press has no pointer position (detail 0), so the caret goes to the end.
            const offset = event.detail > 0 ? textOffsetAt(event.currentTarget, event.clientX, event.clientY) : undefined
            caret.current = offset ?? title.length
            edit.start(title)
          }}
          className="-mx-1.5 cursor-text rounded-md px-1.5 text-left outline-none disabled:cursor-default hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
        >
          {title}
        </button>
      </DialogTitle>
    )
  }

  return (
    <div>
      <DialogTitle className="sr-only">{title}</DialogTitle>
      <Textarea
        autoFocus
        aria-label="Title"
        maxLength={255}
        value={edit.draft}
        onChange={(event) => edit.setDraft(event.target.value)}
        onFocus={(event) => event.target.setSelectionRange(caret.current, caret.current)}
        onBlur={() => edit.finish(true)}
        onKeyDown={edit.onKeyDown}
        // No border, which would push the text 1px and narrow the line; the focus ring shows the editor.
        className={cn('-mx-1.5 min-h-0 w-[calc(100%+0.75rem)] resize-none rounded-md border-0 px-1.5 py-0 md:text-[1.75rem]', heading)}
      />
    </div>
  )
}
