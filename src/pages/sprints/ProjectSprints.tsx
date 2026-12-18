import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { contextSelection, emptySelection, isTableKey, keepVisible, selectRow } from '../../lib/row-selection.ts'
import type { Day } from '../../lib/sprint-dates.ts'
import { DeleteSprintDialog } from './DeleteSprintDialog.tsx'
import { EditSprintDialog } from './EditSprintDialog.tsx'
import { NewSprintsDialog } from './NewSprintsDialog.tsx'
import type { SprintsData } from './sprints-api.ts'
import { deletable, folderOf, isCurrent, isPast, newSprintsDefaults, type SprintRow } from './sprints-logic.ts'
import { SprintRowView } from './SprintRow.tsx'
import { useSprintWrites } from './use-sprint-writes.ts'

interface ProjectSprintsProps {
  client: AzureDevOpsClient
  data: SprintsData
  rows: SprintRow[]
  today: Day
  folded: number
  showEarlier: boolean
  onShowEarlier: (show: boolean) => void
  // Opens Team sprints on this sprint.
  onAssign: (id: string) => void
}

// Every sprint of the project: make, rename, re-date and delete them (D77).
export function ProjectSprints({ client, data, rows, today, folded, showEarlier, onShowEarlier, onAssign }: ProjectSprintsProps) {
  const [project, myTeam] = client.teamKey
  const writes = useSprintWrites(client, onAssign)
  const [editing, setEditing] = useState<SprintRow>()
  const [creating, setCreating] = useState(false)
  // The sprints the delete dialog asks about, kept while it is open, and the past ones left out.
  const [deleting, setDeleting] = useState<{ rows: SprintRow[]; skipped: number }>()
  const shown = useMemo(() => (showEarlier ? rows : rows.slice(folded)), [rows, folded, showEarlier])
  const shownIds = useMemo(() => shown.map((row) => row.id), [shown])
  const [selection, setSelection] = useState(emptySelection<string>)
  const [selectionRows, setSelectionRows] = useState(shownIds)
  // Adjusted while rendering, not in an effect, so a hidden row never shows as selected.
  if (selectionRows !== shownIds) {
    setSelectionRows(shownIds)
    setSelection(keepVisible(selection, shownIds))
  }
  const selected = shown.filter((row) => selection.ids.has(row.id))
  const othersOf = (sprints: SprintRow[]) => [...new Set(sprints.flatMap((row) => row.teams))].filter((team) => team !== myTeam)
  const last = rows.filter((row) => row.end !== undefined).at(-1)

  // A delete from a selected row takes the whole selection; from any other row, that row alone.
  const deleteFrom = (row: SprintRow) => (selection.ids.has(row.id) ? selected : [row])

  function askDelete(sprints: SprintRow[]) {
    const kept = deletable(sprints, today)
    if (kept.length > 0) setDeleting({ rows: kept, skipped: sprints.length - kept.length })
  }

  // The Delete key, or Backspace as on a Mac, asks to delete the selected sprints, as in the backlog.
  const deleteKey = useEffectEvent((event: KeyboardEvent) => {
    if ((event.key !== 'Delete' && event.key !== 'Backspace') || event.repeat || !isTableKey(event) || writes.pending) return
    if (deletable(selected, today).length === 0) return
    event.preventDefault()
    askDelete(selected)
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => deleteKey(event)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-3 px-3">
        <Button onClick={() => setCreating(true)} className="cursor-pointer">
          <Plus />
          New sprints
        </Button>
        <Incomplete teams={data.incomplete} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto border-t bg-background md:rounded-lg md:border md:shadow-sm">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[24%]" />
            <col className="w-[24%]" />
            <col className="w-[12%]" />
            <col />
            <col className="w-12" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-background">
            <tr className="h-8 border-b text-left text-xs font-medium text-muted-foreground">
              <th className="pl-4 font-medium">Name</th>
              <th className="px-2 font-medium">Dates</th>
              <th className="px-2 font-medium">Length</th>
              <th className="px-2 font-medium">Teams</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <EarlierRow folded={folded} showEarlier={showEarlier} onShowEarlier={onShowEarlier} columns={5} />
            {shown.map((row) => (
              <SprintRowView
                key={row.id}
                row={row}
                current={isCurrent(row, today)}
                past={isPast(row, today)}
                selected={selection.ids.has(row.id)}
                busy={writes.pending}
                several={deleteFrom(row).length > 1}
                deleteCount={deletable(deleteFrom(row), today).length}
                onSelect={(mode) => setSelection((current) => selectRow(current, shownIds, row.id, mode))}
                onContextSelect={() => setSelection((current) => contextSelection(current, row.id))}
                onEdit={() => setEditing(row)}
                onAssign={() => onAssign(row.id)}
                onDelete={() => askDelete(deleteFrom(row))}
              />
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-3 text-muted-foreground">
                  This project has no sprints yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {creating && (
        <NewSprintsDialog
          defaults={newSprintsDefaults(rows, today)}
          existing={rows.map((row) => row.name)}
          creating={writes.create.isPending}
          onCreate={(drafts) =>
            writes.create.mutate({ parentPath: last ? folderOf(last.path) : '', drafts }, { onSuccess: () => setCreating(false) })
          }
          onClose={() => setCreating(false)}
        />
      )}
      {editing && (
        <EditSprintDialog
          row={editing}
          others={othersOf([editing])}
          today={today}
          saving={writes.update.isPending}
          onSave={(draft) => writes.update.mutate({ row: editing, draft }, { onSuccess: () => setEditing(undefined) })}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteSprintDialog
          deleting={deleting.rows}
          skipped={deleting.skipped}
          rows={rows}
          others={othersOf(deleting.rows)}
          project={project}
          client={client}
          onDelete={(target) => {
            writes.destroy.mutate({ rows: deleting.rows, target })
            setSelection(emptySelection<string>())
          }}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  )
}

// "Show N earlier sprints", above the two sprints before the current one.
export function EarlierRow({
  folded,
  showEarlier,
  onShowEarlier,
  columns,
}: {
  folded: number
  showEarlier: boolean
  onShowEarlier: (show: boolean) => void
  columns: number
}) {
  if (folded === 0) return null
  return (
    <tr className="border-b">
      <td colSpan={columns} className="h-9 pl-3">
        <Button variant="ghost" size="sm" className="cursor-pointer text-muted-foreground" onClick={() => onShowEarlier(!showEarlier)}>
          {showEarlier ? <ChevronDown /> : <ChevronRight />}
          {showEarlier ? 'Hide' : 'Show'} {folded === 1 ? '1 earlier sprint' : `${folded} earlier sprints`}
        </Button>
      </td>
    </tr>
  )
}

// Teams whose sprints couldn't be read, so they may look as if they use none.
export function Incomplete({ teams }: { teams: string[] }) {
  if (teams.length === 0) return null
  return <span className="text-xs text-muted-foreground">Could not read the sprints of {teams.join(', ')}.</span>
}
