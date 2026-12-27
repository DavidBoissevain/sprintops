import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useMemo, useRef, useState } from 'react'
import { useDefaultLayout } from 'react-resizable-panels'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient, Iteration } from '../../lib/azure-devops.ts'
import type { Backlog } from '../backlog/backlog-api.ts'
import type { BacklogItem, BacklogNode } from '../backlog/backlog-tree.ts'
import { spanOf, sprintSpans } from './plan-dates.ts'
import { barFrame, barHeight, barSegments, barTop, flatten, minRows, rowHeight, weeks } from './plan-geometry.ts'
import { coveredSprints, formatSpan, layoutRows, sprintTotals, sprintWindow, xOfDay, type Grid, type Snap, type Span } from './plan-layout.ts'
import { formatDay, todayOf } from '../../lib/sprint-dates.ts'
import { teamKeyOf } from './plan-storage.ts'
import { columnWidthAt } from './plan-zoom.ts'
import { MilestoneDialog } from './MilestoneDialog.tsx'
import { MilestoneFlags } from './MilestoneFlags.tsx'
import { MilestonePicker } from './MilestonePicker.tsx'
import { PlanBar } from './PlanBar.tsx'
import { PlanSprintHeader } from './PlanSprintHeader.tsx'
import { newChildType, trayGroups } from './plan-tray.ts'
import { PlanTray } from './PlanTray.tsx'
import { PointerTip } from './PointerTip.tsx'
import { useBarDrag, type PlacedItem, type Preview } from './use-bar-drag.ts'
import { useCreateSprint } from './use-create-sprint.ts'
import { useMilestoneDrag } from './use-milestone-drag.ts'
import { useMilestones } from './use-milestones.ts'
import { usePan } from './use-pan.ts'
import { usePlanSettings } from './use-plan-settings.ts'
import { usePlanZoom } from './use-plan-zoom.ts'
import { usePointerDrag } from './use-pointer-drag.ts'
import { ZoomButtons } from './ZoomButtons.tsx'

interface PlanProps {
  client: AzureDevOpsClient
  backlog: Backlog
  iterations: Iteration[]
  // Whether bars snap to whole sprints or to days.
  snap: Snap
  onOpen: (node: BacklogNode) => void
  // Opens the new-item dialog, and the item made in it last.
  onNew: (type: string, parent?: BacklogNode) => void
  created?: BacklogItem
}

const datesOf = formatSpan

// The team's Epics and Features over its sprints, like the team's Miro board
// (David, 2026-12-14). Placing a bar writes only Start and Target dates to Azure
// DevOps; an item without them shows in its sprint (D96).
// Rows, colours and the share per sprint are kept in this browser.
export function Plan({ client, backlog, iterations, snap, onOpen, onNew, created }: PlanProps) {
  const team = teamKeyOf(client.teamKey)
  const settings = usePlanSettings(team)
  const { zoom, rows, allocations, colourOf } = settings
  const [earlier, setEarlier] = useState(0)
  const [dragging, setDragging] = useState(false)
  // The milestone being edited, by its index, or a new one.
  const [milestoneDialog, setMilestoneDialog] = useState<{ index?: number }>()
  const milestones = useMilestones(client)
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
  const stepZoom = usePlanZoom({ scroller, shown: sprints.length > 0, zoom, onZoom: settings.changeZoom, dragging })
  // Only the next sprint can be created, so upcoming sprints keep following on.
  const nextSprint = sprints.find((sprint) => !sprint.iteration)
  const createSprint = useCreateSprint(client, iterations)

  const items = useMemo(() => {
    const portfolio = new Set(backlog.portfolioTypes)
    return flatten(backlog.tree).filter((node) => portfolio.has(node.type))
  }, [backlog])
  const placed: PlacedItem[] = items.flatMap((node) => {
    const span = spanOf(node, spans)
    return span ? [{ node, span }] : []
  })
  const groups = useMemo(
    () => trayGroups(backlog.tree, backlog.portfolioTypes, backlog.topType, (node) => !!spanOf(node, spans)),
    [backlog, spans],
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
  const { preview, settling, previewRows, dragBar, dragNew, unplan } = useBarDrag({
    client,
    grid,
    sprints,
    spans,
    width,
    snap,
    settings,
    placed,
    layout,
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
  // bar lands: bars it pushes down slide there while it is dragged.
  const bars = placed.map((item) => {
    const lifted = preview?.node.id === item.node.id && preview.span ? preview : undefined
    const span = lifted?.span ?? (settling?.id === item.node.id ? settling.span : item.span)
    const row = previewRows?.get(item.node.id) ?? layout.get(item.node.id) ?? 0
    return { item, span, row, lifted }
  })
  const landing = bars.find((bar) => bar.lifted && !bar.lifted.overTray)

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
        {...barFrame(left, right)}
        top={lifted?.live?.top ?? row * rowHeight + barTop}
        height={barHeight}
        colour={colourOf(node)}
        dates={datesOf(span)}
        segments={barSegments(grid, sprints, allocations[node.id], span, left, right)}
        lifted={!!lifted}
        animated={!ghost && !lifted && (settling?.id === node.id || !!preview)}
        onDragStart={(event, mode, opens) => dragBar(event, placedItem, mode, opens)}
        onOpen={() => onOpen(node)}
        onColour={(colour) => settings.changeColour(node.id, colour)}
        onRemove={() => unplan(node)}
        onPercent={(key, percent) => settings.changePercent(node.id, key, percent)}
      />
    )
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
            {sprints.length > 0 && <ZoomButtons zoom={zoom} onStep={stepZoom} />}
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
                    <PlanSprintHeader
                      sprints={sprints}
                      columnWidth={columnWidth}
                      today={today}
                      totals={totals}
                      hasEarlier={hasEarlier}
                      onEarlier={() => setEarlier(earlier + 3)}
                      nextSprint={nextSprint}
                      createSprint={createSprint}
                    />
                    {milestones.plan.data && (
                      <MilestoneFlags
                        milestones={shownMilestones}
                        middleOf={middleOf}
                        onDragStart={dragMilestone}
                        onEdit={(index) => setMilestoneDialog({ index })}
                        onDelete={deleteMilestone}
                      />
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
                    {landing && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute z-10 rounded-[4px] border-2 border-dashed border-primary/50 bg-primary/5"
                        style={{
                          ...barFrame(xOfDay(grid, landing.span.from), xOfDay(grid, landing.span.to)),
                          top: landing.row * rowHeight + barTop,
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
          <ResizablePanel id="tray" defaultSize={260} minSize={144} groupResizeBehavior="preserve-pixel-size">
            <PlanTray
              ref={tray}
              groups={groups}
              spanOf={(node) => spanOf(node, spans)}
              topType={backlog.topType ?? 'Epic'}
              newTopType={backlog.topType}
              newChildType={newChildType(backlog.topType, backlog.childTypes, backlog.portfolioTypes)}
              onNew={onNew}
              created={created}
              colourOf={colourOf}
              onColour={settings.changeColour}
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
      {preview && tip && (
        <PointerTip x={preview.x} y={preview.y}>
          {tip}
        </PointerTip>
      )}
    </>
  )
}
