import { Ellipsis, Pencil, Trash2, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { DatePicker } from '../../components/date/DatePicker.tsx'
import { formatRange, type Day } from '../../lib/sprint-dates.ts'
import type { SprintDraft } from '../../lib/sprint-nodes.ts'
import { SharedWarning } from './SharedWarning.tsx'
import { editProblem, folderOf, lengthLabel, type SprintRow } from './sprints-logic.ts'

interface SprintRowViewProps {
  row: SprintRow
  // The teams other than yours that use it, for the warning on an edit.
  others: string[]
  current: boolean
  past: boolean
  today: Day
  editing: boolean
  busy: boolean
  onEdit: () => void
  onCancel: () => void
  onSave: (draft: SprintDraft) => void
  onAssign: () => void
  onDelete: () => void
}

const columns = 5

// One sprint of the project. Clicking its name or dates edits both in place; Save
// sends the name and both dates together (D76). Its teams open Team sprints (D77).
export function SprintRowView({ row, others, current, past, today, editing, busy, onEdit, onCancel, onSave, onAssign, onDelete }: SprintRowViewProps) {
  if (editing) return <EditRows row={row} others={others} today={today} busy={busy} onCancel={onCancel} onSave={onSave} />
  const dated = row.start !== undefined && row.end !== undefined
  const folder = folderOf(row.path)
  return (
    <tr className={cn('group border-b hover:bg-muted/50', current && 'bg-primary/5', past && 'text-muted-foreground')}>
      <td className="h-10 pr-2 pl-4">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={onEdit} className={cn('-ml-1 truncate rounded px-1 hover:bg-muted', !past && 'font-medium')}>
            {folder && <span className="font-normal text-muted-foreground">{`${folder}\\`}</span>}
            {row.name}
          </button>
          {current && <span className="shrink-0 rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary">Current</span>}
        </div>
      </td>
      <td className="px-2">
        <button type="button" onClick={onEdit} className="-ml-1 rounded px-1 tabular-nums hover:bg-muted">
          {dated ? formatRange(row.start!, row.end!) : <span className="text-muted-foreground">No dates</span>}
        </button>
      </td>
      <td className="px-2 text-muted-foreground">{dated ? lengthLabel(row.start!, row.end!) : ''}</td>
      <td className="px-2">
        <button
          type="button"
          onClick={onAssign}
          title="Assign teams"
          aria-label={`Teams of ${row.name}: ${row.teams.length ? row.teams.join(', ') : 'none'}`}
          className="-ml-1 flex max-w-full min-w-6 gap-1 overflow-hidden rounded-md p-1 hover:bg-muted"
        >
          {row.teams.length ? (
            row.teams.map((team) => (
              <span key={team} className="shrink-0 rounded-full bg-muted px-1.5 text-xs text-muted-foreground">
                {team}
              </span>
            ))
          ) : (
            <span className="px-1 text-muted-foreground/60">—</span>
          )}
        </button>
      </td>
      <td className="pr-2 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${row.name}`} disabled={busy} />}>
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem className="cursor-pointer" onClick={onEdit}>
              <Pencil />
              Rename or change dates
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer" onClick={onAssign}>
              <Users />
              Assign teams
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className="cursor-pointer" disabled={past} onClick={onDelete}>
              <Trash2 />
              {past ? "Past sprints can't be deleted" : 'Delete sprint…'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  )
}

function EditRows({ row, others, today, busy, onCancel, onSave }: Pick<SprintRowViewProps, 'row' | 'others' | 'today' | 'busy' | 'onCancel' | 'onSave'>) {
  const [name, setName] = useState(row.name)
  const [start, setStart] = useState(row.start ?? today)
  const [end, setEnd] = useState(row.end ?? today)
  const [problem, setProblem] = useState<string>()
  const changed = name.trim() !== row.name || start !== row.start || end !== row.end

  function submit(event: FormEvent) {
    event.preventDefault()
    const found = editProblem(name, start, end)
    if (found) return setProblem(found)
    if (!changed) return onCancel()
    onSave({ name: name.trim(), start, end })
  }

  return (
    <>
      <tr className="bg-primary/5">
        <td colSpan={columns} className="px-4 pt-2">
          {/* The form spans both rows through `form=`, since a form can't wrap table rows. */}
          <form id={`edit-${row.id}`} onSubmit={submit} />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              form={`edit-${row.id}`}
              aria-label="Name"
              autoFocus
              onKeyDown={(event) => event.key === 'Escape' && onCancel()}
              className="w-56"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setProblem(undefined)
              }}
            />
            <DatePicker label="Start" size="short" value={start} onChange={(day) => (setStart(day), setProblem(undefined))} />
            <span className="text-muted-foreground">to</span>
            <DatePicker label="End" size="short" value={end} onChange={(day) => (setEnd(day), setProblem(undefined))} />
            {start <= end && <span className="text-sm text-muted-foreground">{lengthLabel(start, end)}</span>}
          </div>
        </td>
      </tr>
      <tr className="border-b bg-primary/5">
        <td colSpan={columns} className="px-4 pt-2 pb-2.5">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
              <SharedWarning others={others} effect="A new name or new dates apply to them too." />
              {problem && <span className="text-sm text-destructive">{problem}</span>}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" form={`edit-${row.id}`} size="sm" disabled={busy}>
                Save
              </Button>
            </div>
          </div>
        </td>
      </tr>
    </>
  )
}
