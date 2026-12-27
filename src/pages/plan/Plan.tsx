import { Eye, EyeOff, Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient, Iteration } from '../../lib/azure-devops.ts'
import { reasonOf, type Backlog } from '../backlog/backlog-api.ts'
import type { BacklogItem, BacklogNode } from '../backlog/backlog-tree.ts'
import type { UndoStack } from '../backlog/undo/use-undo.ts'
import { defaultColour, type BarLook } from './plan-colours.ts'
import { spanOf, sprintSpans } from './plan-dates.ts'
import { barFrame, barHeight, barSegments, barTop, flatten, minRows, rowHeight, weeks } from './plan-geometry.ts'
import { coveredSprints, formatSpan, layoutRows, sprintTotals, sprintWindow, xOfDay, type Grid, type Snap, type Span } from './plan-layout.ts'
import { formatDay, todayOf } from '../../lib/sprint-dates.ts'
import { columnWidthAt } from './plan-zoom.ts'
import { MilestoneDialog } from './MilestoneDialog.tsx'
import { MilestoneFlags } from './MilestoneFlags.tsx'
import { MilestonePicker } from './MilestonePicker.tsx'
import { PlanBar } from './PlanBar.tsx'
import { PlanSprintHeader } from './PlanSprintHeader.tsx'
import { newChildType, trayGroups } from './plan-tray.ts'
import { PlanTray } from './PlanTray.tsx'
import { PointerTip } from './PointerTip.tsx'
import { useBarDrag, type Landing, type PlacedItem, type Preview } from './use-bar-drag.ts'
import { useBarSelection } from './use-bar-selection.ts'
import { useCreateSprint } from './use-create-sprint.ts'
import { useFinishedItems } from './use-finished-items.ts'
import { useMilestoneDrag } from './use-milestone-drag.ts'
import { useMilestones } from './use-milestones.ts'
import { usePan } from './use-pan.ts'
import type { PlanLayout } from './use-plan-layout.ts'
import { usePlanSettings } from './use-plan-settings.ts'
import { usePlanZoom } from './use-plan-zoom.ts'
import { usePointerDrag } from './use-pointer-drag.ts'
import { useTrayPanel } from './use-tray-panel.ts'
import { ZoomButtons } from './ZoomButtons.tsx'

interface PlanProps {
  client: AzureDevOpsClient
  backlog: Backlog
  iterations: Iteration[]
  // Whether bars snap to whole sprints or to days.
  snap: Snap
  // How much of an item's colour its bar shows.
  barLook: BarLook
  // The team's rows, shares and colours, held by App so Ctrl+Z can put them back.
  kept: PlanLayout
  undo: UndoStack
  onOpen: (node: BacklogNode) => void
  // Opens the new-item dialog, and the item made in it last.
  onNew: (type: string, parent?: BacklogNode) => void
  created?: BacklogItem
}

const datesOf = formatSpan

// The team's Epics and Features over its sprints, like the team's Miro board
// (David, 2026-12-14). Placing a bar writes only Start and Target dates to Azure
// DevOps; an item without them shows in its sprint (D96). Finished items show in the
// sprints on screen, but can't be moved (D99).
// Rows, colours and the share per sprint are kept next to the work items (D100).
export function Plan({ client, backlog, iterations, snap, barLook, kept, undo, onOpen, onNew, created }: PlanProps) {
  const { zoom, changeZoom, showPercentages, changeShowPercentages } = usePlanSettings()
  const { rows, allocations, colours } = kept
  const colourOf = (node: BacklogNode) => colours[node.id] ?? defaultColour(node.type)
  const [earlier, setEarlier] = useState(0)
  const [dragging, setDragging] = useState(false)
  // The milestone being edited, by its index, or a new one.
  const [milestoneDialog, setMilestoneDialog] = useState<{ index?: number }>()
  const milestones = useMilestones(client, kept.milestonePlan, kept.chooseMilestonePlan)
  const scroller = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLDivElement>(null)
  const startDrag = usePointerDrag(setDragging)
  const { panning, pan } = usePan(scroller, startDrag)
  const today = todayOf()

  const { sprints, hasEarlier } = useMemo(() => sprintWindow(iterations, today, earlier), [iterations, today, earlier])
  const spans = useMemo(() => sprintSpans(iterations), [iterations])
  const columnWidth = columnWidthAt(zoom)
  const grid: Grid = { sprints, columnWidth }
  const width = sprints.length * columnWidth
  const stepZoom = usePlanZoom({ scroller, shown: sprints.length > 0, zoom, onZoom: changeZoom, dragging })
  // Only the next sprint can be created, so upcoming sprints keep following on.
  const nextSprint = sprints.find((sprint) => !sprint.iteration)
  const createSprint = useCreateSprint(client, iterations)

  const items = useMemo(() => {
    const portfolio = new Set(backlog.portfolioTypes)
    return flatten(backlog.tree).filter((node) => portfolio.has(node.type))
  }, [backlog])
  const finished = useFinishedItems(client, backlog, sprints)
  // Without those still in the backlog, which reloads on its own after an item's state changes.
  const finishedItems = useMemo(() => {
    const open = new Set(items.map((node) => node.id))
    return (finished.data ?? []).filter((node) => !open.has(node.id))
  }, [finished.data, items])
  const placedOf = (nodes: BacklogNode[]): PlacedItem[] =>
    nodes.flatMap((node) => {
      const span = spanOf(node, spans)
      return span ? [{ node, span }] : []
    })
  const placedOpen = placedOf(items)
  const placed = [...placedOpen, ...placedOf(finishedItems)]
  const finishedIds = new Set(finishedItems.map((node) => node.id))
  const groups = useMemo(
    () => trayGroups(backlog.tree, backlog.portfolioTypes, backlog.topType, (node) => !!spanOf(node, spans)),
    [backlog, spans],
  )
  const trayPanel = useTrayPanel()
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
  const { selected, box, startBox, clear } = useBarSelection({
    grid,
    bars: placedOpen.map(({ node, span }) => ({ id: node.id, span, row: layout.get(node.id) ?? 0 })),
    scroller,
    body,
    startDrag,
  })
  const { preview, settling, previewRows, dragBar, dragNew, unplan } = useBarDrag({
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
    clearSelection: clear,
    scroller,
    body,
    tray,
    startDrag,
    onOpen,
  })
  const lastRow = Math.max(-1, ...layout.values(), ...(previewRows?.values() ?? []))
  const rowCount = Math.max(minRows, lastRow + 3)
  const { movingMilestone, shownMilestones, middleOf, saveMilestone, deleteMilestone, dragMilestone } = useMilestoneDrag({
    milestones,
    grid,
    sprints,
    scroller,
    startDrag,
  })

  // `span` and `row` are where each bar is, or where it will be once the dragged
  // bars land: bars they push down slide there meanwhile.
  const landings = new Map(preview?.landings.map((landing) => [landing.node.id, landing]))
  const bars = placed.map((item) => {
    const lifted = landings.get(item.node.id)
    const span = lifted?.span ?? settling?.get(item.node.id) ?? item.span
    const row = previewRows?.get(item.node.id) ?? layout.get(item.node.id) ?? 0
    return { item, span, row, lifted }
  })
  const outlines = preview?.overTray ? [] : bars.filter((bar) => bar.lifted)

  const incoming = preview?.landings.find((landing) => !placed.some((item) => item.node.id === landing.node.id))
  const todayX = xOfDay(grid, today) + (xOfDay(grid, today + 1) - xOfDay(grid, today)) / 2
  const showToday = sprints.length > 0 && today >= sprints[0].start && today <= (sprints.at(-1)?.end ?? 0)
  const resizing = preview?.mode === 'from' || preview?.mode === 'to'

  // The sprints a drop lands in, tinted: the one at a dragged edge, or all of them.
  const tinted = new Set(
    (preview?.overTray ? [] : (preview?.landings ?? [])).flatMap(({ span }) => {
      const target = coveredSprints(sprints, span)
      return (preview?.mode === 'from' ? target.slice(0, 1) : preview?.mode === 'to' ? target.slice(-1) : target).map((sprint) => sprint.key)
    }),
  )

  const selectedNodes = placed.flatMap(({ node }) => (selected.has(node.id) ? [node] : []))

  function renderBar(node: BacklogNode, span: Span, row: number, options: { lifted?: Landing; ghost?: boolean } = {}) {
    const { lifted, ghost } = options
    const left = lifted?.live?.left ?? xOfDay(grid, span.from)
    const right = lifted?.live?.right ?? xOfDay(grid, span.to)
    // Wholly before or after the sprints shown.
    if (right <= left) return null
    const placedItem = { node, span }
    // What the bar's menu acts on.
    const nodes = selected.has(node.id) ? selectedNodes : [node]
    return (
      <PlanBar
        key={ghost ? `incoming-${node.id}` : node.id}
        node={node}
        {...barFrame(left, right)}
        top={lifted?.live?.top ?? row * rowHeight + barTop}
        height={barHeight}
        colour={colourOf(node)}
        look={barLook}
        dates={datesOf(span)}
        segments={showPercentages ? barSegments(grid, sprints, allocations[node.id], span, left, right) : []}
        lifted={!!lifted}
        animated={!ghost && !lifted && (!!settling?.has(node.id) || !!preview)}
        selected={selected.has(node.id)}
        finished={finishedIds.has(node.id)}
        count={nodes.length}
        mixedColours={nodes.some((other) => colourOf(other) !== colourOf(node))}
        onDragStart={(event, mode, opens) => dragBar(event, placedItem, mode, opens)}
        onOpen={() => onOpen(node)}
        onColour={(colour) =>
          kept.changeColours(
            nodes.map(({ id }) => id),
            colour,
          )
        }
        onRemove={() => unplan(nodes)}
        onPercent={(key, percent) => kept.changePercent(node.id, key, percent)}
      />
    )
  }

  function tipOf({ node, landings, overTray }: Preview) {
    const [first] = landings
    if (!first) return node.title
    if (landings.length === 1) return overTray ? 'Remove from the plan' : `${datesOf(first.span)} · ${weeks(first.span)}`
    if (overTray) return `Remove ${landings.length} items from the plan`
    const span = { from: Math.min(...landings.map((landing) => landing.span.from)), to: Math.max(...landings.map((landing) => landing.span.to)) }
    return `${landings.length} items · ${datesOf(span)}`
  }

  return (
    <>
      <PageHeader
        title="Delivery plan"
        actions={
          <>
            {sprints.length > 0 && (
              <Button
                variant="ghost"
                aria-pressed={showPercentages}
                title={showPercentages ? 'Hide percentages' : 'Show percentages'}
                className={cn(!showPercentages && 'text-muted-foreground')}
                onClick={() => changeShowPercentages(!showPercentages)}
              >
                {showPercentages ? <Eye /> : <EyeOff />}
                Percentages
              </Button>
            )}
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
          sprints.length > 0 && (
            <>
              <ZoomButtons zoom={zoom} onStep={stepZoom} />
              {finished.isError && (
                <span role="alert" className="ml-2 text-xs text-muted-foreground">
                  Could not load finished items: {reasonOf(finished.error)}
                </span>
              )}
            </>
          )
        }
      />
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden border-t bg-background md:rounded-lg md:border md:shadow-sm',
          dragging && 'select-none',
          dragging && !panning && !box && (resizing || movingMilestone ? '**:cursor-ew-resize!' : '**:cursor-grabbing!'),
        )}
      >
        <ResizablePanelGroup
          orientation="vertical"
          className={cn(
            'min-h-0 flex-1',
            trayPanel.sliding &&
              'motion-safe:not-data-resizing:*:data-panel:[transition:flex-grow_220ms_cubic-bezier(0.2,0.8,0.2,1)]',
          )}
          {...trayPanel.groupProps}
        >
          <ResizablePanel id="plan" minSize={120}>
            {sprints.length === 0 ? (
              <p className="p-3 text-muted-foreground">This team has no sprints with dates yet. Add one in Azure DevOps to plan against it.</p>
            ) : (
              <div ref={scroller} className="relative h-full overflow-auto" onPointerDownCapture={pan}>
                {/* The body fills the panel, so a selection box can start below the last row too. */}
                <div className="relative flex min-h-full flex-col" style={{ width }}>
                  <div className="sticky top-0 z-30 border-b bg-background">
                    <PlanSprintHeader
                      sprints={sprints}
                      columnWidth={columnWidth}
                      today={today}
                      totals={showPercentages ? totals : {}}
                      hasEarlier={hasEarlier}
                      onEarlier={() => setEarlier(earlier + 3)}
                      nextSprint={nextSprint}
                      createSprint={createSprint}
                    />
                    <MilestoneFlags
                      milestones={shownMilestones}
                      todayX={showToday ? todayX : undefined}
                      middleOf={middleOf}
                      onDragStart={dragMilestone}
                      onEdit={(index) => setMilestoneDialog({ index })}
                      onDelete={deleteMilestone}
                    />
                  </div>
                  <div ref={body} className="relative grow" style={{ minHeight: rowCount * rowHeight + barTop * 2 }} onPointerDown={startBox}>
                    {sprints.map((sprint, index) => (
                      <div
                        key={sprint.key}
                        aria-hidden
                        className={cn(
                          'absolute inset-y-0 border-l first:border-l-0',
                          sprint.start <= today && today <= sprint.end && 'bg-primary/3',
                          sprint.end < today && 'bg-foreground/8',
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
                    {/* Before the bars, so a bar covers the lines and none crosses its title (D94). */}
                    {shownMilestones.map((milestone) => (
                      <div
                        key={milestone.index}
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed opacity-70"
                        style={{
                          left: middleOf(milestone.day) - 1,
                          borderColor: milestone.color,
                        }}
                      />
                    ))}
                    {showToday && (
                      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary/60" style={{ left: todayX }} />
                    )}
                    {outlines.map(({ item, span, row }) => (
                      <div
                        key={`landing-${item.node.id}`}
                        aria-hidden
                        className="pointer-events-none absolute z-10 rounded-[4px] border-2 border-dashed border-primary/50 bg-primary/5"
                        style={{
                          ...barFrame(xOfDay(grid, span.from), xOfDay(grid, span.to)),
                          top: row * rowHeight + barTop,
                          height: barHeight,
                        }}
                      />
                    ))}
                    {bars.map(({ item, span, row, lifted }) => renderBar(item.node, span, row, { lifted }))}
                    {incoming &&
                      renderBar(incoming.node, incoming.span, previewRows?.get(incoming.node.id) ?? incoming.row, {
                        lifted: incoming,
                        ghost: true,
                      })}
                    {box && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute z-20 rounded-[2px] border border-primary/60 bg-primary/10"
                        style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel id="tray" groupResizeBehavior="preserve-pixel-size" {...trayPanel.panelProps}>
            <PlanTray
              ref={tray}
              collapsed={trayPanel.collapsed}
              onToggle={trayPanel.toggle}
              groups={groups}
              spanOf={(node) => spanOf(node, spans)}
              topType={backlog.topType ?? 'Epic'}
              newTopType={backlog.topType}
              newChildType={newChildType(backlog.topType, backlog.childTypes, backlog.portfolioTypes)}
              onNew={onNew}
              created={created}
              colourOf={colourOf}
              look={barLook}
              onColour={(id, colour) => kept.changeColours([id], colour)}
              over={!!preview?.overTray}
              dragging={preview?.node.id}
              onDragStart={dragNew}
              onOpen={onOpen}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      {movingMilestone && (
        <PointerTip x={movingMilestone.x} y={movingMilestone.y}>
          {formatDay(movingMilestone.day)}
        </PointerTip>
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
      {preview && (
        <PointerTip x={preview.x} y={preview.y}>
          {tipOf(preview)}
        </PointerTip>
      )}
    </>
  )
}
