import type { Sprint } from '../../lib/sprint-dates.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { coveredSprints, xOfDay, type Allocation, type Grid, type PlacedBar, type Span } from './plan-layout.ts'
import type { BarDragMode, BarSegment } from './PlanBar.tsx'

// How wide a sprint is before zooming.
export const baseColumnWidth = 248
export const rowHeight = 56
export const barHeight = 48
export const barTop = 10
export const minRows = 5
export const barMinWidth = 24

// Where a bar is drawn, in pixels.
export interface BarBox {
  left: number
  right: number
  top: number
}

// Where a bar between two edges is drawn: a little inside them, so neighbours and
// the sprint lines stay apart. Dragging works with the edges themselves.
export const barFrame = (left: number, right: number) => ({ left: left + 2, width: Math.max(right - left, barMinWidth) - 3 })

// A selection box on the plan, in pixels.
export interface Box extends BarBox {
  bottom: number
}

interface Point {
  x: number
  y: number
}

// The box between two corners, whichever way it was drawn.
export const boxBetween = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
})

// The bars the box touches, as they are drawn. A bar outside the sprints shown isn't drawn.
export function barsInBox(grid: Grid, bars: (PlacedBar & { row: number })[], box: Box): number[] {
  return bars.flatMap(({ id, span, row }) => {
    const [from, to] = [xOfDay(grid, span.from), xOfDay(grid, span.to)]
    if (to <= from) return []
    const { left, width } = barFrame(from, to)
    const top = row * rowHeight + barTop
    return left < box.right && left + width > box.left && top < box.bottom && top + barHeight > box.top ? [id] : []
  })
}

export function flatten(nodes: BacklogNode[]): BacklogNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)])
}

export const isOver = (element: Element | null, { clientX, clientY }: PointerEvent) => {
  const rect = element?.getBoundingClientRect()
  return !!rect && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
}

export const weeks = (span: Span) => {
  const days = span.to - span.from
  return days < 14 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${Math.round(days / 7)} weeks`
}

// The bar moved or stretched by the pointer, before it snaps. A dragged edge
// stops one minimum bar width from the other edge, and at the plan's ends.
export function followPointer(mode: BarDragMode, box: BarBox, dx: number, dy: number, planWidth: number): BarBox {
  if (mode === 'move') return { left: box.left + dx, right: box.right + dx, top: Math.max(0, box.top + dy) }
  if (mode === 'from') return { ...box, left: Math.min(box.right - barMinWidth, Math.max(0, box.left + dx)) }
  return { ...box, right: Math.max(box.left + barMinWidth, Math.min(planWidth, box.right + dx)) }
}

// Pixels of each sprint a bar covers, for its percentages.
export function barSegments(grid: Grid, sprints: Sprint[], allocation: Allocation | undefined, span: Span, left: number, right: number): BarSegment[] {
  return coveredSprints(sprints, span).map((sprint) => {
    const start = Math.max(xOfDay(grid, sprint.start), left)
    const end = Math.min(xOfDay(grid, sprint.end + 1), right)
    return {
      key: sprint.key,
      sprintName: sprint.name,
      left: start - left,
      width: end - start,
      percent: allocation?.[sprint.key],
    }
  })
}
