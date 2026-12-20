import { Flag, Pencil, Trash2 } from 'lucide-react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { formatDay } from '../../lib/sprint-dates.ts'
import type { ShownMilestone } from './use-milestone-drag.ts'

interface MilestoneFlagsProps {
  milestones: ShownMilestone[]
  middleOf: (day: number) => number
  onDragStart: (event: ReactPointerEvent, index: number) => void
  onEdit: (index: number) => void
  onDelete: (index: number) => void
}

// The milestones' flags under the sprint names. A flag is dragged to move it,
// and edited or removed from its right-click menu.
export function MilestoneFlags({ milestones, middleOf, onDragStart, onEdit, onDelete }: MilestoneFlagsProps) {
  return (
    <div className="relative h-7 border-t">
      {milestones.map((milestone) => (
        <ContextMenu key={milestone.index}>
          <ContextMenuTrigger
            render={
              <button
                type="button"
                title={`${milestone.label} · ${formatDay(milestone.day)}\nDrag to move, right-click to edit`}
                onPointerDown={(event) => onDragStart(event, milestone.index)}
                className="absolute top-1 flex h-5 max-w-48 cursor-ew-resize touch-none items-center gap-1 rounded-r-full pr-2 pl-1 text-[0.6875rem] font-medium text-white shadow-xs select-none"
                style={{
                  left: middleOf(milestone.day) - 1,
                  backgroundColor: milestone.color,
                }}
              />
            }
          >
            <Flag className="size-3 shrink-0" />
            <span className="truncate">{milestone.label}</span>
          </ContextMenuTrigger>
          {/* React events bubble out of the portal to the flag, which would start a drag. */}
          <ContextMenuContent
            className="w-44"
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <ContextMenuItem className="cursor-pointer" onClick={() => onEdit(milestone.index)}>
              <Pencil />
              Edit
            </ContextMenuItem>
            <ContextMenuItem className="cursor-pointer" variant="destructive" onClick={() => onDelete(milestone.index)}>
              <Trash2 />
              Remove
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      ))}
    </div>
  )
}
