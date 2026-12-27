import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import type { Sprint } from '../../lib/sprint-dates.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import type { UndoStack } from '../backlog/undo/use-undo.ts'
import { barTop, followPointer, isOver, rowHeight, type BarBox } from './plan-geometry.ts'
import { freeRow, insertRows, moveSpans, reallocate, resizeSpan, spanAtX, xOfDay, type Grid, type Snap, type Span } from './plan-layout.ts'
import { datesEdits, inversePlanChange, removeEdits, type PlanChange, type SprintSpans } from './plan-dates.ts'
import type { BarDragMode } from './PlanBar.tsx'
import { usePlanDates, type DatesRequest } from './use-plan-dates.ts'
import type { PlanLayout } from './use-plan-layout.ts'
import { autoScroll, type StartDrag } from './use-pointer-drag.ts'

// How long a dropped bar takes to slide onto where it landed.
const settleMs = 160

// Where a dragged bar will land: `span` and `row`. The bar itself is drawn at `live`,
// under the pointer. An item from the tray has no `before`, the span it leaves.
export interface Landing {
  node: BacklogNode
  before?: Span
  span: Span
  row: number
  live?: BarBox
}

// The bars being dragged, or an item dragged in from the tray (without landings
// while it isn't over the plan). `node` is the one under the pointer.
export interface Preview {
  node: BacklogNode
  mode: BarDragMode | 'new'
  landings: Landing[]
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
  // The team's rows and shares.
  kept: Pick<PlanLayout, 'team' | 'rows' | 'allocations' | 'changeRows' | 'changeAllocations'>
  undo: Pick<UndoStack, 'push'>
  placed: PlacedItem[]
  // Each bar's row as shown now.
  layout: Map<number, number>
  // The bars that move together when one of them is dragged (D97).
  selected: ReadonlySet<number>
  clearSelection: () => void
  scroller: RefObject<HTMLDivElement | null>
  body: RefObject<HTMLDivElement | null>
  tray: RefObject<HTMLDivElement | null>
  startDrag: StartDrag
  onOpen: (node: BacklogNode) => void
}

// Dragging bars on the plan, and items in from the tray or back to it. A drop
// on the plan writes the item's Start and Target dates, one on the tray clears them
// and its sprint (D96). Rows and shares are kept with the team's plan. Ctrl+Z undoes a drop (D98).
export function useBarDrag({
  client,
  grid,
  sprints,
  spans,
  width,
  snap,
  kept,
  undo,
  placed,
  layout,
  selected,
  clearSelection,
  scroller,
  body,
  tray,
  startDrag,
  onOpen,
}: BarDragOptions) {
  const { team, rows, allocations, changeRows, changeAllocations } = kept
  const [preview, setPreview] = useState<Preview>()
  // The bars just dropped, by ID, sliding onto the spans they landed on.
  const [settling, setSettling] = useState<ReadonlyMap<number, Span>>()
  const settleTimer = useRef<number>(undefined)
  const dates = usePlanDates(client)

  const rowOf = (id: number) => layout.get(id) ?? 0

  // Every bar's row after the dragged ones land. Moved and new bars take their row
  // and push the bars they overlap down (David, 2026-12-16); a resized one moves
  // down itself when it overlaps a neighbour.
  function rowsAfter(landings: Landing[], mode: Preview['mode']) {
    if (mode === 'from' || mode === 'to') return new Map([...layout, ...landings.map(({ node, span, row }) => [node.id, freeRowFor(node.id, span, row)] as const)])
    return insertRows(
      placed.map((item) => ({ id: item.node.id, span: item.span, row: rowOf(item.node.id) })),
      landings.map(({ node, span, row }) => ({ id: node.id, span, row })),
    )
  }

  // The first free row at or below `row` for bar `id`. A resized bar stays in its
  // own row while dragged, so only its outline shows that it will move down.
  function freeRowFor(id: number, span: Span, row: number) {
    const others = placed.filter((item) => item.node.id !== id).map((item) => ({ span: item.span, row: rowOf(item.node.id) }))
    return freeRow(others, span, row)
  }

  // Every bar's row once the bars being dragged land.
  const previewRows = preview && preview.landings.length > 0 && !preview.overTray ? rowsAfter(preview.landings, preview.mode) : undefined

  // Saves one drop and puts it on the undo stack, with the shares of the bars in `changes`.
  function save(changes: PlanChange[], kind: DatesRequest['kind']) {
    const sent = changes.filter(({ edits }) => edits.length > 0)
    undo.push({
      kind: 'plan',
      layout: { team, rows, allocations: Object.fromEntries(changes.map(({ node }) => [node.id, allocations[node.id]])) },
      saved:
        sent.length === 0
          ? Promise.resolve([])
          : dates.mutateAsync({ changes: sent, kind }).then(
              ({ saved }) => saved.map(inversePlanChange),
              () => [],
            ),
    })
  }

  // Every bar keeps the row it shows now, so nothing shifts on a reload, and so do
  // finished bars in earlier sprints that aren't loaded (D99). Rows and shares are
  // saved once for all the bars: each save replaces the one before.
  function place(landings: Landing[], mode: Preview['mode']) {
    const after = rowsAfter(landings, mode)
    changeRows({ ...rows, ...Object.fromEntries(after) })
    const shares = landings.flatMap(({ node, before, span }) => {
      const allocation = allocations[node.id]
      return before && allocation ? [[node.id, reallocate(allocation, sprints, before, span, mode === 'move')] as const] : []
    })
    if (shares.length > 0) changeAllocations({ ...allocations, ...Object.fromEntries(shares) })
    const changes = landings.flatMap(({ node, before, span }) =>
      !before || before.from !== span.from || before.to !== span.to ? [{ node, edits: datesEdits(node, span) }] : [],
    )
    // A bar put back where it was is nothing to undo.
    if (changes.length > 0 || [...after].some(([id, row]) => layout.get(id) !== row)) save(changes, 'plan')
  }

  function unplan(nodes: BacklogNode[]) {
    const ids = new Set(nodes.map((node) => String(node.id)))
    const without = <Value,>(record: Record<number, Value>) => Object.fromEntries(Object.entries(record).filter(([id]) => !ids.has(id)))
    changeRows(without(rows))
    changeAllocations(without(allocations))
    // Or they'd still be selected when planned again.
    clearSelection()
    save(
      nodes.map((node) => ({ node, edits: removeEdits(node, spans) })),
      'remove',
    )
  }

  // Keeps dropped bars on their new spans while they slide there, until the backlog
  // cache has the new dates.
  function settle(landings: Landing[]) {
    window.clearTimeout(settleTimer.current)
    setSettling(new Map(landings.map(({ node, span }) => [node.id, span])))
    settleTimer.current = window.setTimeout(() => setSettling(undefined), settleMs)
  }

  // Moving a selected bar moves the whole selection. Pressing any other bar, also to
  // open its menu, clears the selection. An edge only resizes its own bar.
  function dragBar(event: ReactPointerEvent, item: PlacedItem, mode: BarDragMode, opens = false) {
    const isSelected = selected.has(item.node.id)
    if (!isSelected) clearSelection()
    const element = scroller.current
    if (!element) return
    const bars = (mode === 'move' && isSelected ? placed.filter(({ node }) => selected.has(node.id)) : [item]).map(({ node, span }) => {
      const row = rowOf(node.id)
      return { node, span, row, box: { left: xOfDay(grid, span.from), right: xOfDay(grid, span.to), top: row * rowHeight + barTop } }
    })
    const topRow = Math.min(...bars.map((bar) => bar.row))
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
        // The bars stop together when the top one reaches the top.
        const dy = Math.max(pointer.clientY - start.y + element.scrollTop - start.top, -(topRow * rowHeight + barTop))
        const rowShift = mode === 'move' ? Math.max(-topRow, Math.round(dy / rowHeight)) : 0
        const spansAfter =
          mode === 'move'
            ? moveSpans(
                grid,
                bars.map((bar) => bar.span),
                item.span,
                dx,
                snap,
              )
            : [resizeSpan(grid, item.span, mode, dx, snap)]
        next = {
          node: item.node,
          mode,
          landings: bars.map(({ node, span, row, box }, index) => ({
            node,
            before: span,
            span: spansAfter[index],
            row: row + rowShift,
            live: followPointer(mode, box, dx, dy, width),
          })),
          overTray: mode === 'move' && isOver(tray.current, pointer),
          x: pointer.clientX,
          y: pointer.clientY,
        }
        setPreview(next)
      },
      end() {
        setPreview(undefined)
        if (!next) return
        if (next.overTray) unplan(bars.map(({ node }) => node))
        else {
          settle(next.landings)
          place(next.landings, mode)
        }
      },
      click: opens ? () => onOpen(item.node) : undefined,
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
        const span = onPlan ? spanAtX(grid, pointer.clientX - rect.left, snap) : undefined
        next = {
          node,
          mode: 'new',
          landings: rect && span ? [{ node, span, row: Math.max(0, Math.floor((pointer.clientY - rect.top) / rowHeight)) }] : [],
          overTray: false,
          x: pointer.clientX,
          y: pointer.clientY,
        }
        setPreview(next)
      },
      end() {
        setPreview(undefined)
        if (next && next.landings.length > 0) place(next.landings, 'new')
      },
      click: () => onOpen(node),
      cancel: () => setPreview(undefined),
    })
  }

  return { preview, settling, previewRows, dragBar, dragNew, unplan }
}
