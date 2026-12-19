import { useRef, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { parseEffort } from '../backlog/edit/item-edits.ts'
import { useInlineEdit, useSavedValue } from '../backlog/item-dialog/inline-edit.ts'
import { cardValue } from './CardPickers.tsx'

const invalidHint = 'Enter a number of 0 or more'

// A number on a card, such as a task's remaining work or an item's effort, that
// turns into a small input on click. Enter saves, Escape leaves it as it was, and
// empty clears it.
export function HoursField({
  value: loaded,
  label,
  shown,
  className,
  onSave,
}: {
  value?: number
  // What the number is, for screen readers and the tooltip.
  label: string
  // How the number shows on the card; gets undefined when it is empty.
  shown: (value: number | undefined) => ReactNode
  className?: string
  onSave: (value: number | undefined) => void
}) {
  const [value, showSaved] = useSavedValue(loaded)
  const [invalid, setInvalid] = useState(false)
  // The input takes the value's place at its size, and only widens for a longer number.
  const button = useRef<HTMLButtonElement>(null)
  const [width, setWidth] = useState<number>()
  const edit = useInlineEdit((draft) => {
    const parsed = parseEffort(draft)
    if (!parsed) {
      setInvalid(true)
      return false
    }
    setInvalid(false)
    if (parsed.value !== value) {
      showSaved(parsed.value)
      onSave(parsed.value)
    }
  })

  if (edit.draft === undefined) {
    return (
      <button
        ref={button}
        type="button"
        title={label}
        onClick={() => {
          setWidth(button.current?.offsetWidth)
          edit.start(value?.toString() ?? '')
        }}
        className={cn(cardValue, 'tabular-nums', className)}
      >
        {shown(value)}
      </button>
    )
  }

  return (
    <Input
      autoFocus
      aria-label={label}
      title={invalid ? invalidHint : label}
      inputMode="decimal"
      aria-invalid={invalid}
      value={edit.draft}
      onChange={(event) => edit.setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => {
        // Leaving an invalid number puts the old one back.
        if (!parseEffort(edit.draft ?? '')) {
          setInvalid(false)
          edit.finish(false)
        } else edit.finish(true)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setInvalid(false)
        edit.onKeyDown(event)
      }}
      style={{ minWidth: width }}
      // The value's own classes too, so it keeps its place in the row. Like the button,
      // its height comes from the line height plus 1px padding each side, so neither the
      // row's height nor the number's position changes. A set height, even an equal one,
      // drops the number a pixel in Chromium (measured).
      className={cn('-mx-1 -my-px field-sizing-content h-auto w-auto shrink-0 rounded-md border-0 bg-muted px-1 py-px text-xs tabular-nums md:text-xs dark:bg-muted', className)}
    />
  )
}
