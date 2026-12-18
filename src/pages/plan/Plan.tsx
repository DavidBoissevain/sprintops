import { ChevronsLeft, Flag, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useDefaultLayout } from 'react-resizable-panels'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient, Iteration } from '../../lib/azure-devops.ts'
import type { Backlog } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { defaultColour, type PlanColour } from './plan-colours.ts'
import { spanOf } from './plan-dates.ts'
import {
  coveredSprints,
  dayAtX,
  formatPercent,
  formatSpan,
  freeRow,
  insertRow,
  layoutRows,
  moveSpan,
  reallocate,
  resizeSpan,
  spanAtX,
  sprintTotals,
  sprintWindow,
  xOfDay,
  type Allocation,
  type Grid,
  type Span,
} from './plan-layout.ts'
import { formatDay, todayOf } from '../../lib/sprint-dates.ts'
import { loadAllocations, loadColours, loadRows, loadSnap, saveAllocations, saveColours, saveRows, saveSnap, teamKeyOf } from './plan-storage.ts'
import { MilestoneDialog } from './MilestoneDialog.tsx'
import { MilestonePicker } from './MilestonePicker.tsx'
import type { Milestone } from './plan-milestones.ts'
import { PlanBar, type BarDragMode, type BarSegment } from './PlanBar.tsx'
import { trayGroups } from './plan-tray.ts'
import { PlanTray } from './PlanTray.tsx'
import { useCreateSprint } from './use-create-sprint.ts'
import { useMilestones } from './use-milestones.ts'
import { usePlanDates } from './use-plan-dates.ts'
import { usePointerDrag } from './use-pointer-drag.ts'

const columnWidth = 248
const rowHeight = 68
const barHeight = 56
const barTop = 10
const minRows = 5
const scrollEdge = 48
const scrollStep = 18
const barMinWidth = 24
// How long a dropped bar takes to slide onto where it landed.
const settleMs = 160

// Where a bar is drawn, in pixels.
interface BarBox {
  left: number
  right: number
  top: number
}

// A bar being dragged, or an item dragged in from the tray (`span` is missing
// while it isn't over the plan). `span` and `row` are where it will land; a
// dragged bar is drawn at `live`, under the pointer.
interface Preview {
  node: BacklogNode
  mode: BarDragMode | 'new'
  span?: Span
  live?: BarBox
  row: number
  overTray: boolean
  x: number
  y: number
}

interface PlacedItem {
  node: BacklogNode
  span: Span
}

interface PlanProps {
  client: AzureDevOpsClient
  backlog: Backlog
  iterations: Iteration[]
  onOpen: (node: BacklogNode) => void
}

function flatten(nodes: BacklogNode[]): BacklogNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)])
}

const isOver = (element: Element | null, { clientX, clientY }: PointerEvent) => {
  const rect = element?.getBoundingClientRect()
  return !!rect && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
}

const weeks = (span: Span) => {
  const days = span.to - span.from
  return days < 14 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${Math.round(days / 7)} weeks`
}

const datesOf = formatSpan

// The bar moved or stretched by the pointer, before it snaps. A dragged edge
// stops one minimum bar width from the other edge, and at the plan's ends.
function followPointer(mode: BarDragMode, box: BarBox, dx: number, dy: number, planWidth: number): BarBox {
  if (mode === 'move') return { left: box.left + dx, right: box.right + dx, top: Math.max(0, box.top + dy) }
  if (mode === 'from') return { ...box, left: Math.min(box.right - barMinWidth, Math.max(0, box.left + dx)) }
  return { ...box, right: Math.max(box.left + barMinWidth, Math.min(planWidth, box.right + dx)) }
}

// The team's Epics and Features over its sprints, like the team's Miro board
// (David, 2026-12-14). Bars write only Start and Target dates to Azure DevOps.
// Rows, colours and the share per sprint are kept in this browser.
export function Plan({ client, backlog, iterations, onOpen }: PlanProps) {
  const team = teamKeyOf(client.teamKey)
  const [snap, setSnap] = useState(loadSnap)
  const [earlier, setEarlier] = useState(0)
  const [rows, setRows] = useState(() => loadRows(team))
  const [allocations, setAllocations] = useState(() => loadAllocations(team))
  const [colours, setColours] = useState(loadColours)
  const [preview, setPreview] = useState<Preview>()
  // A bar just dropped, sliding onto the span it landed on.
  const [settling, setSettling] = useState<{ id: number; span: Span }>()
  const settleTimer = useRef<number>(undefined)
  const [dragging, setDragging] = useState(false)
  // Panning keeps the normal cursor, unlike dragging a bar or a flag.
  const [panning, setPanning] = useState(false)
  // A milestone being dragged, by its index, and the day it would land on.
  const [movingMilestone, setMovingMilestone] = useState<{
    index: number
    day: number
    x: number
    y: number
  }>()
  // The milestone being edited, by its index, or a new one.
  const [milestoneDialog, setMilestoneDialog] = useState<{ index?: number }>()
  const milestones = useMilestones(client)
  const scroller = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLDivElement>(null)
  const dates = usePlanDates(client)
  const startDrag = usePointerDrag(setDragging)
  const today = todayOf()

  const { sprints, hasEarlier } = useMemo(() => sprintWindow(iterations, today, earlier), [iterations, today, earlier])
  const grid: Grid = { sprints, columnWidth }
  const width = sprints.length * columnWidth
  // Only the next sprint can be created, so upcoming sprints keep following on.
  const nextSprint = sprints.find((sprint) => !sprint.iteration)
  const createSprint = useCreateSprint(client, iterations)

  const items = useMemo(() => {
    const portfolio = new Set(backlog.portfolioTypes)
    return flatten(backlog.tree).filter((node) => portfolio.has(node.type))
  }, [backlog])
  const placed: PlacedItem[] = items.flatMap((node) => {
    const span = spanOf(node)
    return span ? [{ node, span }] : []
  })
  const groups = useMemo(
    () => trayGroups(backlog.tree, backlog.portfolioTypes, backlog.topType, (node) => !!spanOf(node)),
    [backlog],
  )
  // The tray's height, kept in this browser once it is dragged.
  const trayLayout = useDefaultLayout({ id: 'sprintops.plan-tray', panelIds: ['plan', 'tray'], onlySaveAfterUserInteractions: true })
  const layout = layoutRows(
    placed.map(({ node, span }) => ({ id: node.id, span })),
    rows,
  )
  const totals = sprintTotals(
    sprints,
    placed.map(({ node, span }) => ({
      span,
      allocation: allocations[node.id],
    })),
  )
  const outside = placed.filter(({ span }) => sprints.length > 0 && (span.to <= sprints[0].start || span.from > (sprints.at(-1)?.end ?? 0))).length
  // Every bar's row once the bar being dragged lands.
  const previewRows = preview?.span && !preview.overTray ? rowsAfter(preview.node.id, preview.span, preview.row, preview.mode) : undefined
  const lastRow = Math.max(-1, ...layout.values(), ...(previewRows?.values() ?? []))
  const rowCount = Math.max(minRows, lastRow + 3)
  const colourOf = (node: BacklogNode): PlanColour => colours[node.id] ?? defaultColour(node.type)

  function changeSnap(next: typeof snap) {
    setSnap(next)
    saveSnap(next)
  }

  function changeRows(next: Record<number, number>) {
    setRows(next)
    saveRows(team, next)
  }

  function changeAllocations(next: Record<number, Allocation>) {
    setAllocations(next)
    saveAllocations(team, next)
  }

  function changeColour(id: number, colour: PlanColour) {
    const next = { ...colours, [id]: colour }
    setColours(next)
    saveColours(next)
  }

  function changePercent(id: number, key: string, percent: number | undefined) {
    const { [key]: _, ...rest } = allocations[id] ?? {}
    changeAllocations({
      ...allocations,
      [id]: percent === undefined ? rest : { ...rest, [key]: percent },
    })
  }

  // Every bar's row after bar `id` lands on `span` in `row`. A moved or new bar
  // takes that row and pushes the bars it overlaps down (David, 2026-12-16); a
  // resized one moves down itself when it overlaps a neighbour.
  function rowsAfter(id: number, span: Span, row: number, mode: Preview['mode']) {
    if (mode === 'from' || mode === 'to') return new Map(layout).set(id, freeRowFor(id, span, row))
    const bars = placed.map((item) => ({ id: item.node.id, span: item.span, row: layout.get(item.node.id) ?? 0 }))
    return insertRow(bars, id, span, row)
  }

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

  // Scrolls the plan while the pointer is near its edge.
  function autoScroll(event: PointerEvent) {
    const element = scroller.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    if (event.clientX > rect.right - scrollEdge) element.scrollLeft += scrollStep
    else if (event.clientX < rect.left + scrollEdge) element.scrollLeft -= scrollStep
    if (event.clientY > rect.bottom - scrollEdge && event.clientY < rect.bottom) element.scrollTop += scrollStep
    else if (event.clientY < rect.top + scrollEdge && event.clientY > rect.top) element.scrollTop -= scrollStep
  }

  // Drag the empty plan to pan it, like a board. Bars, flags and buttons keep
  // their own drags and clicks; touch already pans natively.
  function pan(event: ReactPointerEvent) {
    const element = scroller.current
    if (!element || event.button !== 0 || event.defaultPrevented || event.pointerType === 'touch') return
    if ((event.target as Element).closest('button, a, input, textarea, [role="button"]')) return
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    }
    setPanning(true)
    startDrag(event, {
      move(pointer) {
        element.scrollLeft = start.left - (pointer.clientX - start.x)
        element.scrollTop = start.top - (pointer.clientY - start.y)
      },
      end: () => setPanning(false),
      click: () => setPanning(false),
      cancel: () => setPanning(false),
    })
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
        autoScroll(pointer)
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
        autoScroll(pointer)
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

  // Pixels of each sprint a bar covers, for its percentages.
  function segmentsOf(id: number, span: Span, left: number, right: number): BarSegment[] {
    return coveredSprints(sprints, span).map((sprint) => {
      const start = Math.max(xOfDay(grid, sprint.start), left)
      const end = Math.min(xOfDay(grid, sprint.end + 1), right)
      return {
        key: sprint.key,
        sprintName: sprint.name,
        left: start - left,
        width: end - start,
        percent: allocations[id]?.[sprint.key],
      }
    })
  }

  // `span` and `row` are where each bar is, or where it will be once the dragged
  // bar lands: bars it pushes down slide there while it is dragged.
  const bars = placed.map((item) => {
    const lifted = preview?.node.id === item.node.id && preview.span ? preview : undefined
    const span = lifted?.span ?? (settling?.id === item.node.id ? settling.span : item.span)
    const row = previewRows?.get(item.node.id) ?? layout.get(item.node.id) ?? 0
    return { item, span, row, lifted }
  })
  const landing = bars.find((bar) => bar.lifted && !bar.lifted.overTray)

  // The first free row at or below `row` for bar `id`. A resized bar stays in its
  // own row while dragged, so only its outline shows that it will move down.
  function freeRowFor(id: number, span: Span, row: number) {
    const others = placed.filter((item) => item.node.id !== id).map((item) => ({ span: item.span, row: layout.get(item.node.id) ?? 0 }))
    return freeRow(others, span, row)
  }

  const incoming = preview?.span && !placed.some((item) => item.node.id === preview.node.id) ? preview : undefined
  const todayX = xOfDay(grid, today) + (xOfDay(grid, today + 1) - xOfDay(grid, today)) / 2
  const showToday = sprints.length > 0 && today >= sprints[0].start && today <= (sprints.at(-1)?.end ?? 0)
  const resizing = preview?.mode === 'from' || preview?.mode === 'to'

  // The sprints a drop lands in, tinted: the one at a dragged edge, or all of them.
  const target = preview?.span && !preview.overTray ? coveredSprints(sprints, preview.span) : []
  const tinted = new Set(
    (preview?.mode === 'from' ? target.slice(0, 1) : preview?.mode === 'to' ? target.slice(-1) : target).map((sprint) => sprint.key),
  )

  function renderBar(node: BacklogNode, span: Span, row: number, options: { lifted?: Preview; ghost?: boolean } = {}) {
    const { lifted, ghost } = options
    const left = lifted?.live?.left ?? xOfDay(grid, span.from)
    const right = lifted?.live?.right ?? xOfDay(grid, span.to)
    // Wholly before or after the sprints shown: the toolbar counts it instead.
    if (right <= left) return null
    const placedItem = { node, span }
    return (
      <PlanBar
        key={ghost ? `incoming-${node.id}` : node.id}
        node={node}
        left={left}
        top={lifted?.live?.top ?? row * rowHeight + barTop}
        width={Math.max(right - left, barMinWidth)}
        height={barHeight}
        colour={colourOf(node)}
        dates={datesOf(span)}
        segments={segmentsOf(node.id, span, left, right)}
        lifted={!!lifted}
        animated={!ghost && !lifted && (settling?.id === node.id || !!preview)}
        onDragStart={(event, mode, opens) => dragBar(event, placedItem, mode, opens)}
        onOpen={() => onOpen(node)}
        onColour={(colour) => changeColour(node.id, colour)}
        onRemove={() => unplan(node)}
        onPercent={(key, percent) => changePercent(node.id, key, percent)}
      />
    )
  }

  const inWindow = (day: number) => sprints.length > 0 && day >= sprints[0].start && day <= (sprints.at(-1)?.end ?? 0)
  const middleOf = (day: number) => xOfDay(grid, day) + (xOfDay(grid, day + 1) - xOfDay(grid, day)) / 2
  const shownMilestones = milestones.milestones
    .map((milestone, index) => ({
      ...milestone,
      index,
      day: movingMilestone?.index === index ? movingMilestone.day : milestone.day,
    }))
    .filter((milestone) => inWindow(milestone.day))

  function saveMilestone(index: number | undefined, milestone: Milestone) {
    const list = milestones.milestones
    milestones.save(index === undefined ? [...list, milestone] : list.map((old, position) => (position === index ? milestone : old)))
  }

  function deleteMilestone(index: number) {
    milestones.save(milestones.milestones.filter((_, position) => position !== index))
  }

  // Drag a flag to move the milestone, by days. It is edited from its right-click menu only.
  function dragMilestone(event: ReactPointerEvent, index: number) {
    const element = scroller.current
    const original = milestones.milestones[index]
    if (!element || !original) return
    const start = {
      x: event.clientX,
      left: element.scrollLeft,
      at: xOfDay(grid, original.day),
    }
    let day = original.day
    startDrag(event, {
      move(pointer) {
        autoScroll(pointer)
        day = Math.min(dayAtX(grid, start.at + pointer.clientX - start.x + element.scrollLeft - start.left), sprints.at(-1)?.end ?? day)
        setMovingMilestone({
          index,
          day,
          x: pointer.clientX,
          y: pointer.clientY,
        })
      },
      end() {
        setMovingMilestone(undefined)
        if (day !== original.day) saveMilestone(index, { ...original, day })
      },
      cancel: () => setMovingMilestone(undefined),
    })
  }

  const tip =
    preview && (preview.overTray ? 'Remove from the plan' : preview.span ? `${datesOf(preview.span)} · ${weeks(preview.span)}` : preview.node.title)

  return (
    <>
      <PageHeader
        title="Delivery plan"
        actions={
          <>
            <MilestonePicker client={client} milestones={milestones} />
            <Button
              variant="outline"
              disabled={!milestones.plan.data}
              title={milestones.plan.data ? undefined : 'Pick a Delivery Plan to keep milestones in first'}
              onClick={() => setMilestoneDialog({})}
            >
              <Plus />
              Milestone
            </Button>
          </>
        }
        toolbar={
          <>
            <span className="mr-1 text-sm text-muted-foreground">Snap to</span>
            <div className="flex h-8 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Snap to">
              {(['sprint', 'day'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={snap === option}
                  onClick={() => changeSnap(option)}
                  className={cn(
                    'rounded-md px-3 text-sm font-medium text-muted-foreground',
                    snap === option && 'bg-background text-foreground shadow-xs',
                  )}
                >
                  {option === 'sprint' ? 'Sprints' : 'Days'}
                </button>
              ))}
            </div>
            {outside > 0 && (
              <span className="ml-3 text-sm text-muted-foreground">
                {outside === 1 ? '1 planned item falls' : `${outside} planned items fall`} outside these sprints
              </span>
            )}
          </>
        }
      />
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden border-t bg-background md:rounded-lg md:border md:shadow-sm',
          dragging && 'select-none',
          dragging && !panning && (resizing || movingMilestone ? '**:cursor-ew-resize!' : '**:cursor-grabbing!'),
        )}
      >
        <ResizablePanelGroup
          orientation="vertical"
          className="min-h-0 flex-1"
          defaultLayout={trayLayout.defaultLayout}
          onLayoutChanged={trayLayout.onLayoutChanged}
        >
          <ResizablePanel id="plan" minSize={120}>
            {sprints.length === 0 ? (
              <p className="p-3 text-muted-foreground">This team has no sprints with dates yet. Add one in Azure DevOps to plan against it.</p>
            ) : (
              <div ref={scroller} className="relative h-full overflow-auto" onPointerDown={pan}>
                <div className="relative" style={{ width }}>
                  <div className="sticky top-0 z-30 border-b bg-background">
                    <div className="flex">
                      {sprints.map((sprint, index) => {
                        const current = sprint.start <= today && today <= sprint.end
                        const upcoming = !sprint.iteration
                        return (
                          <div
                            key={sprint.key}
                            className={cn(
                              'flex h-14 shrink-0 flex-col justify-center gap-0.5 border-l px-3 first:border-l-0',
                              current && 'bg-primary/5',
                              upcoming && 'bg-[repeating-linear-gradient(135deg,transparent_0_7px,var(--border)_7px_8px)]',
                            )}
                            style={{ width: columnWidth }}
                          >
                            <div className="flex items-center gap-2">
                              {index === 0 && hasEarlier && (
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  className="-ml-1.5 text-muted-foreground"
                                  aria-label="Show three earlier sprints"
                                  title="Show three earlier sprints"
                                  onClick={() => setEarlier(earlier + 3)}
                                >
                                  <ChevronsLeft />
                                </Button>
                              )}
                              <span className={cn('truncate text-base font-semibold', current && 'text-primary', upcoming && 'text-muted-foreground')}>
                                {sprint.name}
                              </span>
                              {totals[sprint.key] !== undefined && <SprintTotal total={totals[sprint.key]} />}
                              {sprint === nextSprint && (
                                <Button
                                  variant="outline"
                                  size="xs"
                                  className="ml-auto bg-background"
                                  disabled={createSprint.isPending}
                                  title={`Create ${sprint.name} (${formatDay(sprint.start)} – ${formatDay(sprint.end)}) in Azure DevOps and add it to this team`}
                                  onClick={() => createSprint.mutate(sprint)}
                                >
                                  <Plus />
                                  {createSprint.isPending ? 'Creating…' : 'Create'}
                                </Button>
                              )}
                            </div>
                            <span className="truncate text-xs text-muted-foreground">
                              {formatDay(sprint.start)} – {formatDay(sprint.end)}
                              {current && ' · now'}
                              {upcoming && ' · not created'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    {milestones.plan.data && (
                      <div className="relative h-7 border-t">
                        {shownMilestones.map((milestone) => (
                          <ContextMenu key={milestone.index}>
                            <ContextMenuTrigger
                              render={
                                <button
                                  type="button"
                                  title={`${milestone.label} · ${formatDay(milestone.day)}\nDrag to move, right-click to edit`}
                                  onPointerDown={(event) => dragMilestone(event, milestone.index)}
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
                              <ContextMenuItem className="cursor-pointer" onClick={() => setMilestoneDialog({ index: milestone.index })}>
                                <Pencil />
                                Edit
                              </ContextMenuItem>
                              <ContextMenuItem className="cursor-pointer" variant="destructive" onClick={() => deleteMilestone(milestone.index)}>
                                <Trash2 />
                                Remove
                              </ContextMenuItem>
                            </ContextMenuContent>
                          </ContextMenu>
                        ))}
                      </div>
                    )}
                  </div>
                  <div ref={body} className="relative" style={{ height: rowCount * rowHeight + barTop * 2 }}>
                    {sprints.map((sprint, index) => (
                      <div
                        key={sprint.key}
                        aria-hidden
                        className={cn(
                          'absolute inset-y-0 border-l first:border-l-0',
                          sprint.start <= today && today <= sprint.end && 'bg-primary/3',
                          !sprint.iteration && 'bg-[repeating-linear-gradient(135deg,transparent_0_7px,var(--border)_7px_8px)] opacity-60',
                        )}
                        style={{ left: index * columnWidth, width: columnWidth }}
                      />
                    ))}
                    {sprints.map(
                      (sprint, index) =>
                        tinted.has(sprint.key) && (
                          <div
                            key={`target-${sprint.key}`}
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 bg-primary/5"
                            style={{ left: index * columnWidth, width: columnWidth }}
                          />
                        ),
                    )}
                    {shownMilestones.map((milestone) => (
                      <div
                        key={milestone.index}
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 z-10 border-l-2 border-dashed opacity-70"
                        style={{
                          left: middleOf(milestone.day) - 1,
                          borderColor: milestone.color,
                        }}
                      />
                    ))}
                    {showToday && (
                      <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-primary/60" style={{ left: todayX }} />
                    )}
                    {landing && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute z-10 rounded-lg border-2 border-dashed border-primary/50 bg-primary/5"
                        style={{
                          left: xOfDay(grid, landing.span.from),
                          top: landing.row * rowHeight + barTop,
                          width: Math.max(xOfDay(grid, landing.span.to) - xOfDay(grid, landing.span.from), barMinWidth),
                          height: barHeight,
                        }}
                      />
                    )}
                    {bars.map(({ item, span, row, lifted }) => renderBar(item.node, span, row, { lifted }))}
                    {incoming?.span &&
                      renderBar(incoming.node, incoming.span, previewRows?.get(incoming.node.id) ?? incoming.row, {
                        lifted: incoming,
                        ghost: true,
                      })}
                  </div>
                </div>
              </div>
            )}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel id="tray" defaultSize={260} minSize={110} groupResizeBehavior="preserve-pixel-size">
            <PlanTray
              ref={tray}
              groups={groups}
              topType={backlog.topType ?? 'Epic'}
              colourOf={colourOf}
              onColour={changeColour}
              over={!!preview?.overTray}
              dragging={preview?.node.id}
              onDragStart={dragNew}
              onOpen={onOpen}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      {movingMilestone && (
        <div
          className="pointer-events-none fixed z-50 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background shadow-md"
          style={{ left: movingMilestone.x + 14, top: movingMilestone.y + 14 }}
        >
          {formatDay(movingMilestone.day)}
        </div>
      )}
      {milestoneDialog && milestones.plan.data && (
        <MilestoneDialog
          milestone={milestoneDialog.index === undefined ? undefined : milestones.milestones[milestoneDialog.index]}
          day={today}
          planName={milestones.plan.data.name}
          onSave={(milestone) => saveMilestone(milestoneDialog.index, milestone)}
          onDelete={milestoneDialog.index === undefined ? undefined : deleteMilestone.bind(null, milestoneDialog.index)}
          onClose={() => setMilestoneDialog(undefined)}
        />
      )}
      {preview && tip && (
        <div
          className="pointer-events-none fixed z-50 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background shadow-md"
          style={{ left: preview.x + 14, top: preview.y + 14 }}
        >
          {tip}
        </div>
      )}
    </>
  )
}

// The team's time planned in a sprint, from the bars' percentages. Over 100% warns.
function SprintTotal({ total }: { total: number }) {
  const over = total > 100
  return (
    <span
      title={over ? 'More than all of the team’s time' : 'Share of the team’s time planned'}
      className={cn(
        'shrink-0 rounded-full px-1.5 text-[0.6875rem] leading-4 font-semibold tabular-nums',
        over
          ? 'bg-destructive/15 text-destructive'
          : total === 100
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
            : 'bg-muted text-muted-foreground',
      )}
    >
      {formatPercent(total)}
    </span>
  )
}
