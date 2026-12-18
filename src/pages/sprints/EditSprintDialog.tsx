import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '../../components/date/DatePicker.tsx'
import type { Day } from '../../lib/sprint-dates.ts'
import type { SprintDraft } from '../../lib/sprint-nodes.ts'
import { SharedWarning } from './SharedWarning.tsx'
import { editProblem, lengthLabel, type SprintRow } from './sprints-logic.ts'

interface EditSprintDialogProps {
  row: SprintRow
  // The teams other than yours that use it, for the warning.
  others: string[]
  today: Day
  saving: boolean
  onSave: (draft: SprintDraft) => void
  onClose: () => void
}

// A label still tied to its field for screen readers, but clicking it does nothing:
// only a click in the field itself focuses it or opens the date picker.
const FieldLabel = (props: React.ComponentProps<typeof Label>) => <Label {...props} onClick={(event) => event.preventDefault()} />

// Renames and re-dates one sprint; Save sends the name and both dates together (D76).
export function EditSprintDialog({ row, others, today, saving, onSave, onClose }: EditSprintDialogProps) {
  const [name, setName] = useState(row.name)
  const [start, setStart] = useState(row.start ?? today)
  const [end, setEnd] = useState(row.end ?? today)
  const [problem, setProblem] = useState<string>()
  const changed = name.trim() !== row.name || start !== row.start || end !== row.end

  function submit(event: FormEvent) {
    event.preventDefault()
    const found = editProblem(name, start, end)
    if (found) return setProblem(found)
    if (!changed) return onClose()
    onSave({ name: name.trim(), start, end })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>Edit sprint</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-[4rem_1fr] items-center gap-x-3 gap-y-2.5">
            <FieldLabel htmlFor="edit-sprint-name">Name</FieldLabel>
            <Input
              id="edit-sprint-name"
              autoFocus
              aria-invalid={!name.trim()}
              value={name}
              onChange={(event) => (setName(event.target.value), setProblem(undefined))}
            />
            <FieldLabel htmlFor="edit-sprint-start">Start</FieldLabel>
            <DatePicker id="edit-sprint-start" value={start} onChange={(day) => (setStart(day), setProblem(undefined))} />
            <FieldLabel htmlFor="edit-sprint-end">End</FieldLabel>
            <DatePicker id="edit-sprint-end" value={end} onChange={(day) => (setEnd(day), setProblem(undefined))} />
            <span className="text-sm text-muted-foreground">Length</span>
            <span className="text-sm text-muted-foreground">{start <= end ? lengthLabel(start, end) : '—'}</span>
          </div>
          <SharedWarning others={others} effect="A new name or new dates apply to them too." />
          {problem && <p className="text-sm text-destructive">{problem}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" className="cursor-pointer" />}>Cancel</DialogClose>
            <Button type="submit" className="cursor-pointer" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
