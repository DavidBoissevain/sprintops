import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { DatePicker } from '../../components/date/DatePicker.tsx'
import { formatRange } from '../../lib/sprint-dates.ts'
import type { SprintDraft } from '../../lib/sprint-nodes.ts'
import { maxNewSprints, plannedSprints, type NewSprintsForm } from './sprints-logic.ts'

interface NewSprintsDialogProps {
  defaults: NewSprintsForm
  // The project's last sprint, which the defaults continue from.
  lastName?: string
  // The names of the project's sprints.
  existing: string[]
  creating: boolean
  onCreate: (drafts: SprintDraft[]) => void
  onClose: () => void
}

const statusText = { new: 'new', exists: 'already exists' }

// Makes several sprints back to back, after a preview (D76). They're created in the
// project only, next to its last sprint; teams are ticked afterwards (D77).
export function NewSprintsDialog({ defaults, lastName, existing, creating, onCreate, onClose }: NewSprintsDialogProps) {
  const [form, setForm] = useState(defaults)
  // The number fields as typed, so they can be cleared while typing.
  const [countText, setCountText] = useState(String(defaults.count))
  const [weeksText, setWeeksText] = useState(String(defaults.weeks))
  const planned = plannedSprints(form, existing)
  const toWrite = planned.filter((sprint) => sprint.status === 'new')
  const noName = !form.name.trim()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (noName || toWrite.length === 0) return
    onCreate(toWrite.map(({ name, start, end }) => ({ name, start, end })))
  }

  // Keeps what was typed, and takes it into the form once it's a whole number from 1.
  function setNumber(key: 'count' | 'weeks', max: number, value: string, setText: (text: string) => void) {
    setText(value)
    const parsed = Math.floor(Number(value))
    if (value.trim() && parsed >= 1) setForm((current) => ({ ...current, [key]: Math.min(max, parsed) }))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>New sprints</DialogTitle>
            <DialogDescription>
              {lastName ? `Continues from ${lastName}, the project's last sprint.` : 'The first sprints of the project.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-2.5">
            <Label htmlFor="new-sprints-count">How many</Label>
            <Input
              id="new-sprints-count"
              type="number"
              min={1}
              max={maxNewSprints}
              className="w-20"
              value={countText}
              onChange={(event) => setNumber('count', maxNewSprints, event.target.value, setCountText)}
            />
            <Label htmlFor="new-sprints-weeks">Length</Label>
            <div className="flex items-center gap-2">
              <Input
                id="new-sprints-weeks"
                type="number"
                min={1}
                max={52}
                className="w-20"
                value={weeksText}
                onChange={(event) => setNumber('weeks', 52, event.target.value, setWeeksText)}
              />
              <span className="text-sm text-muted-foreground">weeks</span>
            </div>
            <Label htmlFor="new-sprints-first">First starts</Label>
            <DatePicker id="new-sprints-first" value={form.first} onChange={(first) => setForm((current) => ({ ...current, first }))} />
            <Label htmlFor="new-sprints-name">First name</Label>
            <div className="flex min-w-0 items-center gap-2">
              <Input
                id="new-sprints-name"
                autoFocus
                aria-invalid={noName}
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              />
              <span className="shrink-0 text-sm text-muted-foreground">and counting up</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Preview</span>
            <ul className="divide-y rounded-lg border text-sm">
              {planned.map((sprint) => (
                <li key={sprint.start} className="flex items-center gap-3 px-3 py-1.5">
                  <span className="w-28 truncate font-medium">{sprint.name || '—'}</span>
                  <span className="tabular-nums">{formatRange(sprint.start, sprint.end)}</span>
                  <span className={cn('ml-auto text-xs text-muted-foreground', sprint.status === 'exists' && 'text-amber-600 dark:text-amber-400')}>
                    {statusText[sprint.status]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={creating || noName || toWrite.length === 0}>
              {creating ? 'Creating…' : toWrite.length === 1 ? 'Create 1 sprint' : `Create ${toWrite.length} sprints`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
