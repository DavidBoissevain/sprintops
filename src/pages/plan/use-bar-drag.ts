import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import type { Sprint } from '../../lib/sprint-dates.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { barTop, followPointer, isOver, rowHeight, type BarBox } from './plan-geometry.ts'
import { freeRow, insertRow, moveSpan, reallocate, resizeSpan, spanAtX, xOfDay, type Grid, type Snap, type Span } from './plan-layout.ts'
import type { SprintSpans } from './plan-dates.ts'
import type { BarDragMode } from './PlanBar.tsx'
import { usePlanDates } from './use-plan-dates.ts'
import type { PlanSettings } from './use-plan-settings.ts'
import { autoScroll, type StartDrag } from './use-pointer-drag.ts'

// How long a dropped bar takes to slide onto where it landed.
const settleMs = 160

// A bar being dragged, or an item dragged in from the tray (`span` is missing
// while it isn't over the plan). `span` and `row` are where it will land; a
// dragged bar is drawn at `live`, under the pointer.
export interface Preview {
  node: BacklogNode
  mode: BarDragMode | 'new'
  span?: Span
  live?: BarBox
  row: number
  overTray: boolean
  x: number
  y: number
}

export interface PlacedItem {
  node: BacklogNode
  span: Span
}

interface BarDragOptions {
  client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>
  grid: Grid
  sprints: Sprint[]
  // Where an item without dates sits, by its iteration path.
  spans: SprintSpans
  // The plan's width in pixels.
  width: number
  snap: Snap
  settings: PlanSettings
  placed: PlacedItem[]
  // Each bar's row as shown now.
  layout: Map<number, number>
  scroller: RefObject<HTMLDivElement | null>
  body: RefObject<HTMLDivElement | null>
  tray: RefObject<HTMLDivElement | null>
  startDrag: StartDrag
  onOpen: (node: BacklogNode) => void
}

// Dragging bars on the plan, and items in from the tray or back to it. A drop
// on the plan writes the item's Start and Target dates, one on the tray clears them
// and its sprint (D96). Rows and shares are kept in the browser.
export function useBarDrag({ client, grid, sprints, spans, width, snap, settings, placed, layout, scroller, body, tray, startDrag, onOpen }: BarDragOptions) {
  const { rows, allocations, changeRows, changeAllocations } = settings
  const [preview, setPreview] = useState<Preview>()
  // A bar just dropped, sliding onto the span it landed on.
  const [settling, setSettling] = useState<{ id: number; span: Span }>()
  const settleTimer = useRef<number>(undefined)
  const dates = usePlanDates(client, spans)

  // Every bar's row after bar `id` lands on `span` in `row`. A moved or new bar
  // takes that row and pushes the bars it overlaps down (David, 2026-12-16); a
  // resized one moves down itself when it overlaps a neighbour.
  function rowsAfter(id: number, span: Span, row: number, mode: Preview['mode']) {
    if (mode === 'from' || mode === 'to') return new Map(layout).set(id, freeRowFor(id, span, row))
    const bars = placed.map((item) => ({ id: item.node.id, span: item.span, row: layout.get(item.node.id) ?? 0 }))
    return insertRow(bars, id, span, row)
  }

  // The first free row at or below `row` for bar `id`. A resized bar stays in its
  // own row while dragged, so only its outline shows that it will move down.
  function freeRowFor(id: number, span: Span, row: number) {
    const others = placed.filter((item) => item.node.id !== id).map((item) => ({ span: item.span, row: layout.get(item.node.id) ?? 0 }))
    return freeRow(others, span, row)
  }

  // Every bar's row once the bar being dragged lands.
  const previewRows = preview?.span && !preview.overTray ? rowsAfter(preview.node.id, preview.span, preview.row, preview.mode) : undefined

  // Every bar keeps the row it shows now, so nothing shifts on a reload.
  function place(node: BacklogNode, before: Span | undefined, span: Span, row: number, mode: Preview['mode']) {
    const move = mode === 'move'
    changeRows(Object.fromEntries(rowsAfter(node.id, span, row, mode)))
    const allocation = allocations[node.id]
    if (before && allocation)
      changeAllocations({
        ...allocations,
        [node.id]: reallocate(allocation, sprints, before, span, move),
      })
    if (!before || before.from !== span.from || before.to !== span.to) dates.mutate({ node, span })
  }

  function unplan(node: BacklogNode) {
    const { [node.id]: _row, ...restRows } = rows
    const { [node.id]: _allocation, ...restAllocations } = allocations
    changeRows(restRows)
    changeAllocations(restAllocations)
    dates.mutate({ node, span: undefined })
  }

  // Keeps a dropped bar on its new span while it slides there, until the backlog
  // cache has the new dates.
  function settle(id: number, span: Span) {
    window.clearTimeout(settleTimer.current)
    setSettling({ id, span })
    settleTimer.current = window.setTimeout(() => setSettling(undefined), settleMs)
  }

  function dragBar(event: ReactPointerEvent, { node, span }: PlacedItem, mode: BarDragMode, opens = false) {
    const element = scroller.current
    if (!element) return
    const row = layout.get(node.id) ?? 0
    const box = { left: xOfDay(grid, span.from), right: xOfDay(grid, span.to), top: row * rowHeight + barTop }
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    }
    let next: Preview | undefined
    startDrag(event, {
      move(pointer) {
        autoScroll(element, pointer)
        const dx = pointer.clientX - start.x + element.scrollLeft - start.left
        const dy = pointer.clientY - start.y + element.scrollTop - start.top
        next = {
          node,
          mode,
          span: mode === 'move' ? moveSpan(grid, span, dx, snap) : resizeSpan(grid, span, mode, dx, snap),
          live: followPointer(mode, box, dx, dy, width),
          row: mode === 'move' ? Math.max(0, Math.round(row + dy / rowHeight)) : row,
          overTray: mode === 'move' && isOver(tray.current, pointer),
          x: pointer.clientX,
          y: pointer.clientY,
        }
        setPreview(next)
      },
      end() {
        setPreview(undefined)
        if (!next?.span) return
        if (next.overTray) unplan(node)
        else {
          settle(node.id, next.span)
          place(node, span, next.span, next.row, mode)
        }
      },
      click: opens ? () => onOpen(node) : undefined,
      cancel: () => setPreview(undefined),
    })
  }

  function dragNew(event: ReactPointerEvent, node: BacklogNode) {
    let next: Preview | undefined
    startDrag(event, {
      move(pointer) {
        if (scroller.current) autoScroll(scroller.current, pointer)
        const rect = body.current?.getBoundingClientRect()
        const onPlan = rect && isOver(scroller.current, pointer) && !isOver(tray.current, pointer)
        next = {
          node,
          mode: 'new',
          span: onPlan ? spanAtX(grid, pointer.clientX - rect.left, snap) : undefined,
          row: rect ? Math.max(0, Math.floor((pointer.clientY - rect.top) / rowHeight)) : 0,
          overTray: false,
          x: pointer.clientX,
          y: pointer.clientY,
        }
        setPreview(next)
      },
      end() {
        setPreview(undefined)
        if (next?.span) place(node, undefined, next.span, next.row, 'new')
      },
      click: () => onOpen(node),
      cancel: () => setPreview(undefined),
    })
  }

  return { preview, settling, previewRows, dragBar, dragNew, unplan }
}
