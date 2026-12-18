import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { parseEffort } from '../edit/item-edits.ts'
import { Empty } from './DialogParts.tsx'
import { editableValue, useInlineEdit, useSavedValue } from './inline-edit.ts'

export function EffortField({
  effort: loaded,
  editable,
  label = 'Effort',
  onSave,
}: {
  effort?: number
  editable: boolean
  // What the number is, such as Effort or Remaining work.
  label?: string
  onSave: (effort: number | undefined) => void
}) {
  const [effort, showSaved] = useSavedValue(loaded)
  const [invalid, setInvalid] = useState(false)
  const edit = useInlineEdit((draft) => {
    const parsed = parseEffort(draft)
    if (!parsed) {
      setInvalid(true)
      return false
    }
    setInvalid(false)
    if (parsed.value !== effort) {
      showSaved(parsed.value)
      onSave(parsed.value)
    }
  })

  if (edit.draft === undefined) {
    return (
      <button type="button" disabled={!editable} onClick={() => edit.start(effort?.toString() ?? '')} className={cn(editableValue, 'tabular-nums')}>
        {effort ?? <Empty>No {label.toLowerCase()}</Empty>}
      </button>
    )
  }

  return (
    <>
      <Input
        autoFocus
        aria-label={label}
        inputMode="decimal"
        aria-invalid={invalid}
        value={edit.draft}
        onChange={(event) => edit.setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => edit.finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setInvalid(false)
          edit.onKeyDown(event)
        }}
        // Sits exactly where the value was, on the hover background it had when clicked:
        // no border to move the text, and the focus ring shows the editor.
        className="-mx-2 h-8 w-[calc(100%+1rem)] rounded-md border-0 bg-muted px-2 text-[0.8125rem] tabular-nums md:text-[0.8125rem] dark:bg-muted"
      />
      {invalid && <span className="mt-1 text-xs text-destructive">Enter a number of 0 or more</span>}
    </>
  )
}
