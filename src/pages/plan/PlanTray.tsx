import { Inbox, Search } from 'lucide-react'
import { useState, type PointerEvent, type Ref } from 'react'
import { cn } from '@/lib/utils'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { TypeIcon } from '../backlog/BacklogIcons.tsx'
import { planColours, type PlanColour } from './plan-colours.ts'

interface PlanTrayProps {
  ref: Ref<HTMLDivElement>
  items: BacklogNode[]
  colourOf: (id: number) => PlanColour
  // A bar is being dragged over the tray, to take it off the plan.
  over: boolean
  dragging?: number
  onDragStart: (event: PointerEvent, node: BacklogNode) => void
  onOpen: (node: BacklogNode) => void
}

// Epics and Features without both a start and a target date. Drag one onto the
// plan to give it dates, or drop a bar here to clear them.
export function PlanTray({ ref, items, colourOf, over, dragging, onDragStart, onOpen }: PlanTrayProps) {
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter((node) => words.every((word) => `${node.title} ${node.id}`.toLowerCase().includes(word)))

  return (
    <div
      ref={ref}
      className={cn('flex max-h-44 shrink-0 flex-col gap-2 border-t bg-muted/30 px-3 py-2.5 transition-colors', over && 'bg-primary/10')}
    >
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Inbox className="size-3.5" />
          {over ? 'Drop to remove from the plan' : `Not planned · ${items.length}`}
        </span>
        <label className="relative ml-auto">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find"
            aria-label="Find an item that is not planned"
            className="h-7 w-44 rounded-md border bg-background pr-2 pl-7 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </label>
      </div>
      <div className="flex min-h-0 flex-wrap gap-1.5 overflow-auto">
        {shown.length === 0 && (
          <span className="text-xs text-muted-foreground">
            {items.length === 0 ? 'Every Epic and Feature is on the plan.' : 'Nothing matches.'}
          </span>
        )}
        {shown.map((node) => (
          <button
            key={node.id}
            type="button"
            title={`${node.title}\nDrag onto the plan, or click to open`}
            onPointerDown={(event) => onDragStart(event, node)}
            onClick={(event) => event.detail === 0 && onOpen(node)}
            className={cn(
              'flex h-8 max-w-72 cursor-grab touch-none items-center gap-1.5 rounded-md border border-dashed px-2.5 text-[0.8125rem] font-medium select-none hover:border-solid',
              planColours[colourOf(node.id)].bar,
              dragging === node.id && 'opacity-40',
            )}
          >
            <TypeIcon type={node.type} />
            <span className="truncate">{node.title}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
