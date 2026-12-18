import { Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { hasModifier, selectMode, type SelectMode } from '../../lib/row-selection.ts'
import { formatRange } from '../../lib/sprint-dates.ts'
import { folderOf, lengthLabel, type SprintRow } from './sprints-logic.ts'

interface SprintRowViewProps {
  row: SprintRow
  current: boolean
  past: boolean
  // Shaded as in the backlog: click, Shift+click and Ctrl+click select rows.
  selected: boolean
  busy: boolean
  // Whether its menus act on several selected sprints. Edit is then left out, since
  // sprints are edited one at a time.
  several: boolean
  // The sprints a delete from this row would remove: the selection's, without past ones.
  deleteCount: number
  onSelect: (mode: SelectMode) => void
  // A right-click or the "…" menu, before the menu opens.
  onContextSelect: () => void
  onEdit: () => void
  onAssign: () => void
  onDelete: () => void
}

// One sprint of the project. Clicking its name opens the edit dialog (D76); its teams
// open Team sprints (D77). Edit and delete are also in its menu and on right-click.
// With Shift, Ctrl or Cmd held, the name and teams select the row instead.
export function SprintRowView({
  row,
  current,
  past,
  selected,
  busy,
  several,
  deleteCount,
  onSelect,
  onContextSelect,
  onEdit,
  onAssign,
  onDelete,
}: SprintRowViewProps) {
  const dated = row.start !== undefined && row.end !== undefined
  const folder = folderOf(row.path)
  const deleteLabel = deleteCount === 0 ? "Past sprints can't be deleted" : deleteCount === 1 ? 'Delete sprint…' : `Delete ${deleteCount} sprints…`
  return (
    <ContextMenu onOpenChange={(open) => open && onContextSelect()}>
      <ContextMenuTrigger
        className="select-auto"
        render={
          <tr
            aria-selected={selected}
            className={cn(
              'group cursor-default border-b',
              // As in the backlog: hover is lighter than selection, and a selected row keeps its colour.
              selected ? 'bg-accent' : cn('hover:bg-accent/50', current && 'bg-primary/5'),
              past && 'text-muted-foreground',
            )}
            // Without this, Shift+click would also select text between the two rows.
            onMouseDown={(event) => event.shiftKey && event.preventDefault()}
            onClick={(event) => onSelect(selectMode(event))}
          />
        }
      >
        <td className="h-10 pr-2 pl-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={(event) => !hasModifier(event) && onEdit()}
              disabled={busy}
              className={cn(
                // The same hover as a title in the backlog.
                '-mx-1 -my-px min-w-0 cursor-pointer truncate rounded-md px-1 py-px text-left ring-inset transition-colors not-disabled:hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default',
                !past && 'font-medium',
              )}
            >
              {folder && <span className="font-normal text-muted-foreground">{`${folder}\\`}</span>}
              {row.name}
            </button>
            {current && <span className="shrink-0 rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary">Current</span>}
          </div>
        </td>
        <td className="px-2 tabular-nums">{dated ? formatRange(row.start!, row.end!) : <span className="text-muted-foreground">No dates</span>}</td>
        <td className="px-2 text-muted-foreground">{dated ? lengthLabel(row.start!, row.end!) : ''}</td>
        <td className="px-2">
          <button
            type="button"
            onClick={(event) => !hasModifier(event) && onAssign()}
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
        {/* Clicks here, the menu's included, don't reach the row, so they keep the selection. */}
        <td className="pr-2 text-right" onClick={(event) => event.stopPropagation()}>
          <DropdownMenu onOpenChange={(open) => open && onContextSelect()}>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${row.name}`} disabled={busy} />}>
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              {!several && (
                <DropdownMenuItem className="cursor-pointer" onClick={onEdit}>
                  <Pencil />
                  Edit
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" className="cursor-pointer" disabled={deleteCount === 0} onClick={onDelete}>
                <Trash2 />
                {deleteLabel}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </td>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-auto">
        {!several && (
          <ContextMenuItem className="cursor-pointer" disabled={busy} onClick={onEdit}>
            <Pencil />
            Edit
          </ContextMenuItem>
        )}
        <ContextMenuItem variant="destructive" className="cursor-pointer" disabled={busy || deleteCount === 0} onClick={onDelete}>
          <Trash2 />
          {deleteLabel}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
