import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import type { Day } from '../../lib/sprint-dates.ts'
import { DeleteSprintDialog } from './DeleteSprintDialog.tsx'
import { NewSprintsDialog } from './NewSprintsDialog.tsx'
import type { SprintsData } from './sprints-api.ts'
import { folderOf, isCurrent, newSprintsDefaults, type SprintRow } from './sprints-logic.ts'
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
  const [editing, setEditing] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<SprintRow>()
  const shown = showEarlier ? rows : rows.slice(folded)
  const othersOf = (row: SprintRow) => row.teams.filter((team) => team !== myTeam)
  const last = rows.filter((row) => row.end !== undefined).at(-1)

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-3 px-3 md:px-0">
        <Button onClick={() => setCreating(true)} className="cursor-pointer">
          <Plus />
          New sprints
        </Button>
        <span className="text-sm text-muted-foreground">
          {rows.length === 1 ? '1 sprint' : `${rows.length} sprints`} in {project}
        </span>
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
                others={othersOf(row)}
                current={isCurrent(row, today)}
                past={row.end !== undefined && row.end < today}
                today={today}
                editing={editing === row.id}
                busy={writes.pending}
                onEdit={() => setEditing(row.id)}
                onCancel={() => setEditing(undefined)}
                onSave={(draft) => writes.update.mutate({ row, draft }, { onSuccess: () => setEditing(undefined) })}
                onAssign={() => onAssign(row.id)}
                onDelete={() => setDeleting(row)}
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
          lastName={last?.name}
          existing={rows.map((row) => row.name)}
          creating={writes.create.isPending}
          onCreate={(drafts) =>
            writes.create.mutate({ parentPath: last ? folderOf(last.path) : '', drafts }, { onSuccess: () => setCreating(false) })
          }
          onClose={() => setCreating(false)}
        />
      )}
      {deleting && (
        <DeleteSprintDialog
          row={deleting}
          rows={rows}
          others={othersOf(deleting)}
          project={project}
          client={client}
          onDelete={(target) => writes.destroy.mutate({ row: deleting, target })}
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
