import { useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

// A value that turns into its editor on click. The hover background shows it can be changed.
export const editableValue =
  '-mx-2 flex min-h-8 max-w-[calc(100%+1rem)] min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent'

export const heading = 'text-[1.75rem] leading-[1.2] font-semibold tracking-tight'

// The title's editor, also used for a new item's title. No border, which would
// push the text 1px and narrow the line; the focus ring shows the editor.
export const titleEditor = cn('-mx-1.5 min-h-0 w-[calc(100%+0.75rem)] resize-none rounded-md border-0 px-1.5 py-0 md:text-[1.75rem]', heading)

// Escape leaves the editor without closing the dialog, and Enter saves.
// `onCommit` returns false to keep the editor open, such as for invalid input.
export function useInlineEdit(onCommit: (draft: string) => false | void) {
  const [draft, setDraft] = useState<string>()
  // Blur can follow Enter or Escape as the editor goes away; only the first counts.
  const finished = useRef(false)

  function start(value: string) {
    finished.current = false
    setDraft(value)
  }

  function finish(save: boolean) {
    if (finished.current || draft === undefined) return
    if (save && onCommit(draft) === false) return
    finished.current = true
    setDraft(undefined)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault()
      finish(true)
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      finish(false)
    }
  }

  return { draft, setDraft, start, finish, onKeyDown }
}

// The cache takes the optimistic edit a moment after the editor closes, so the
// saved value is shown from the start instead of the old one flashing back.
// The next value from outside, the edit landing or a reload, takes over.
export function useSavedValue<T>(value: T) {
  const [saved, setSaved] = useState<{ value: T; over: T }>()
  const current = saved !== undefined && Object.is(saved.over, value)
  if (saved !== undefined && !current) setSaved(undefined)
  return [current ? saved.value : value, (next: T) => setSaved({ value: next, over: value })] as const
}
