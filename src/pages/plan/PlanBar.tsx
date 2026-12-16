import { Check, ExternalLink, Undo2 } from 'lucide-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { TypeIcon } from '../backlog/BacklogIcons.tsx'
import { colourNames, planColours, type PlanColour } from './plan-colours.ts'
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
  dates: string
  segments: BarSegment[]
  // Being dragged: shown lifted, and the menu and percentages are out of reach.
  lifted?: boolean
  // Slides to a new place instead of jumping: just dropped, or pushed aside by a bar being dragged.
  animated?: boolean
  onDragStart: (event: PointerEvent, mode: BarDragMode) => void
  onOpen: () => void
  onColour: (colour: PlanColour) => void
  onRemove: () => void
  onPercent: (key: string, percent: number | undefined) => void
}

const item = 'cursor-pointer'
const segmentLabelMin = 44

// A Feature or Epic on the plan: big, soft and simple, like a sticky note
// stretched over the sprints it runs in. Drag it to move it, drag an edge to
// change its dates, click it to open the item.
export function PlanBar({
  node,
  left,
  top,
  width,
  height,
  colour,
  dates,
  segments,
  lifted,
  animated,
  onDragStart,
  onOpen,
  onColour,
  onRemove,
  onPercent,
}: PlanBarProps) {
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
            aria-label={`${node.type} ${node.title}, ${dates}`}
            title={`${node.title}\n${dates}`}
            onPointerDown={(event) => onDragStart(event, 'move')}
            onKeyDown={keyDown}
            className={cn(
              'group absolute flex cursor-grab touch-none items-center justify-center rounded-lg border px-4 select-none',
              'shadow-xs outline-none hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring',
              animated ? 'transition-[left,top,width,box-shadow] duration-150 ease-out motion-reduce:transition-none' : 'transition-shadow',
              planColours[colour].bar,
              lifted && 'z-20 shadow-lg ring-2 ring-primary/40',
            )}
            style={{ left, top, width, height }}
          />
        }
      >
        {segments.map(
          (segment) =>
            segment.width >= segmentLabelMin && (
              <div key={segment.key} className="absolute top-1" style={{ left: segment.left + 4 }}>
                {!lifted && (
                  <PercentPopover sprintName={segment.sprintName} percent={segment.percent} onChange={(percent) => onPercent(segment.key, percent)} />
                )}
              </div>
            ),
        )}
        <span className="flex min-w-0 items-center gap-1.5 pt-2 text-[0.9375rem] leading-tight font-medium">
          <TypeIcon type={node.type} />
          <span className="line-clamp-2 text-center">{node.title}</span>
        </span>
        <span
          aria-hidden
          onPointerDown={(event) => {
            event.stopPropagation()
            onDragStart(event, 'from')
          }}
          className="absolute inset-y-0 left-0 flex w-3.5 cursor-ew-resize items-center justify-center"
        >
          <span className="h-5 w-1 rounded-full bg-foreground/25 opacity-0 group-hover:opacity-100" />
        </span>
        <span
          aria-hidden
          onPointerDown={(event) => {
            event.stopPropagation()
            onDragStart(event, 'to')
          }}
          className="absolute inset-y-0 right-0 flex w-3.5 cursor-ew-resize items-center justify-center"
        >
          <span className="h-5 w-1 rounded-full bg-foreground/25 opacity-0 group-hover:opacity-100" />
        </span>
      </ContextMenuTrigger>
      {/* React events bubble out of the portal to the bar, which would drag or open the item. */}
      <ContextMenuContent className="w-52" onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <ContextMenuGroup>
          <ContextMenuLabel className="truncate">{node.title}</ContextMenuLabel>
        </ContextMenuGroup>
        <ContextMenuSeparator />
        <ContextMenuItem className={item} onClick={onOpen}>
          <ExternalLink />
          Open
        </ContextMenuItem>
        <ColourMenu colour={colour} onColour={onColour} />
        <ContextMenuSeparator />
        <ContextMenuItem className={item} onClick={onRemove}>
          <Undo2 />
          Remove from plan
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

// The colour choice in a bar's or tray chip's menu.
export function ColourMenu({ colour, onColour }: { colour: PlanColour; onColour: (colour: PlanColour) => void }) {
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger className={item}>
        <span className={cn('size-4 rounded border', planColours[colour].bar)} />
        Colour
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="w-40">
        {colourNames.map((name) => (
          <ContextMenuItem key={name} className={item} onClick={() => onColour(name)}>
            <span className={cn('size-4 rounded border', planColours[name].bar)} />
            {planColours[name].label}
            {name === colour && <Check className="ml-auto" />}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}
