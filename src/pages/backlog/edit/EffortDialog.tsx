import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { parseEffort } from './item-edits.ts'

interface EffortDialogProps {
  // The effort every item has, or undefined when they differ or have none.
  effort?: number
  mixed: boolean
  count: number
  label: string
  onSave: (effort: number | undefined) => void
  onClose: () => void
}

// Effort for the selected items, from the right-click menu. Empty clears it.
export function EffortDialog({ effort, mixed, count, label, onSave, onClose }: EffortDialogProps) {
  const [draft, setDraft] = useState(effort?.toString() ?? '')
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseEffort(draft)
    if (!parsed) {
      setInvalid(true)
      return
    }
    onSave(parsed.value)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xs">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{count === 1 ? 'For this item. Leave empty to clear it.' : `For ${count} items. Leave empty to clear it.`}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            <Input
              autoFocus
              aria-label={label}
              inputMode="decimal"
              aria-invalid={invalid}
              placeholder={mixed ? 'Mixed' : undefined}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setInvalid(false)
              }}
              onFocus={(event) => event.target.select()}
              className="tabular-nums"
            />
            {invalid && <span className="text-xs text-destructive">Enter a number of 0 or more</span>}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
