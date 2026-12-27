import { Check, X } from 'lucide-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { colourNames, planColours, planLooks, type BarLook, type PlanColour } from './plan-colours.ts'
import { PercentPopover } from './PercentPopover.tsx'

export type BarDragMode = 'move' | 'from' | 'to'

// One sprint of a bar, in pixels from the bar's left edge.
export interface BarSegment {
  key: string
  sprintName: string
  left: number
  width: number
  percent?: number
}

interface PlanBarProps {
  node: BacklogNode
  left: number
  top: number
  width: number
  height: number
  colour: PlanColour
  look: BarLook
  dates: string
  segments: BarSegment[]
  // Being dragged: shown lifted, and the menu and percentages are out of reach.
  lifted?: boolean
  // Slides to a new place instead of jumping: just dropped, or pushed aside by a bar being dragged.
  animated?: boolean
  selected?: boolean
  // Done or closed: muted, and its dates can't be changed here (D99).
  finished?: boolean
  // How many bars the menu acts on: the whole selection from a selected bar (D97).
  count?: number
  // Those bars differ in colour.
  mixedColours?: boolean
  // `opens`: released without moving, the press opens the item.
  onDragStart: (event: PointerEvent, mode: BarDragMode, opens?: boolean) => void
  onOpen: () => void
  onColour: (colour: PlanColour) => void
  onRemove: () => void
  onPercent: (key: string, percent: number | undefined) => void
}

const item = 'cursor-pointer'
const segmentLabelMin = 44

// A Feature or Epic on the plan: a card in its colour, over the sprints it runs in
// (D94, D102). Drag it to move it, drag an edge to change its dates,
// click its name to open the item. A finished one only opens.
export function PlanBar({
  node,
  left,
  top,
  width,
  height,
  colour,
  look,
  dates,
  segments,
  lifted,
  animated,
  selected,
  finished,
  count = 1,
  mixedColours,
  onDragStart,
  onOpen,
  onColour,
  onRemove,
  onPercent,
}: PlanBarProps) {
  // A finished one is muted, the same in every look.
  const classes = planLooks[finished ? 'subtle' : look]
  const labels = segments.filter((segment) => segment.width >= segmentLabelMin)

  function keyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onOpen()
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            role="button"
            tabIndex={0}
            aria-label={`${node.type} ${node.title}, ${dates}${finished ? ', finished' : ''}${selected ? ', selected' : ''}`}
            title={`${node.title}\n${dates}${finished ? ` · ${node.state}` : ''}`}
            onPointerDown={finished ? undefined : (event) => onDragStart(event, 'move')}
            onKeyDown={keyDown}
            className={cn(
              'group absolute flex items-center pr-2.5 pl-3.5 select-none',
              !finished && 'cursor-grab touch-none',
              // The gap keeps the ring clear of a bar in a colour close to it.
              'ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
              animated
                ? 'transition-[left,top,width,box-shadow] duration-150 ease-out motion-reduce:transition-none'
                : 'transition-shadow',
              classes.card,
              planColours[colour].plan,
              // Opaque, so no milestone line shows through (D94).
              finished && 'bg-muted text-muted-foreground shadow-none before:opacity-50',
              selected && 'ring-2 ring-primary/70 ring-offset-1',
              lifted && 'z-20 shadow-lg ring-2 ring-primary/40',
            )}
            style={{ left, top, width, height }}
          />
        }
      >
        {!lifted &&
          labels.map((segment) => (
            // The first one lines up with the title.
            <div key={segment.key} className="absolute bottom-0.5" style={{ left: segment.left === 0 ? 11 : segment.left + 2 }}>
              <PercentPopover sprintName={segment.sprintName} percent={segment.percent} className={classes.percent} onChange={(percent) => onPercent(segment.key, percent)} />
            </div>
          ))}
        {/* Stays in view while the start of the bar is scrolled away. Leaves room for the
            percentages also when none is filled in, so the title never moves for them. Without
            that row, a long title gets a second line (D103). */}
        <span className={cn('sticky left-3.5 flex max-w-full min-w-0 items-center text-[0.8125rem] leading-tight font-medium', labels.length > 0 && '-translate-y-2')}>
          {/* Only the name opens the item, as in the backlog: the rest of the bar drags. */}
          <span
            onPointerDown={
              finished
                ? undefined
                : (event) => {
                    event.stopPropagation()
                    onDragStart(event, 'move', true)
                  }
            }
            onClick={finished ? onOpen : undefined}
            className={cn(
              '-mx-1 cursor-pointer rounded-md px-1 transition-colors',
              labels.length > 0 ? 'truncate' : 'line-clamp-2 break-words',
              !lifted && 'hover:bg-foreground/10',
            )}
          >
            {node.title}
          </span>
        </span>
        {!finished &&
          (['from', 'to'] as const).map((edge) => (
            <span
              key={edge}
              aria-hidden
              onPointerDown={(event) => {
                event.stopPropagation()
                onDragStart(event, edge)
              }}
              className={cn('absolute inset-y-0 flex w-3.5 cursor-ew-resize items-center justify-center', edge === 'from' ? 'left-0' : 'right-0')}
            >
              <span className={cn('h-5 w-1 rounded-full opacity-0 group-hover:opacity-100', classes.grip)} />
            </span>
          ))}
      </ContextMenuTrigger>
      {/* React events bubble out of the portal to the bar, which would drag or open the item. */}
      <ContextMenuContent className="w-52" onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <ColourMenu colour={colour} mixed={mixedColours} onColour={onColour} />
        {!finished && (
          <ContextMenuItem className={item} onClick={onRemove}>
            <X />
            {count > 1 ? `Remove ${count} items from plan` : 'Remove from plan'}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

interface ColourMenuProps {
  colour: PlanColour
  // It sets several items that differ in colour, so none is ticked.
  mixed?: boolean
  onColour: (colour: PlanColour) => void
}

// The colour choice in a bar's or tray chip's menu.
export function ColourMenu({ colour, mixed, onColour }: ColourMenuProps) {
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger className={item}>
        <span className={cn('size-4 rounded bg-(--plan)', planColours[colour].plan)} />
        Colour
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="w-40">
        {colourNames.map((name) => (
          <ContextMenuItem key={name} className={item} onClick={() => onColour(name)}>
            <span className={cn('size-4 rounded bg-(--plan)', planColours[name].plan)} />
            {planColours[name].label}
            {name === colour && !mixed && <Check className="ml-auto" />}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}
