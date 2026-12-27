import type { Iteration } from '../../lib/azure-devops.ts'
import { datedSprints, formatDay, keyOf, nextSprintName, type Day, type Sprint } from '../../lib/sprint-dates.ts'

// A bar's dates. `to` is the day after the target date, so a span of one sprint
// runs from its start to the next sprint's start.
export interface Span {
  from: Day
  to: Day
}

// "4 Jan – 24 Jan": the start and target dates.
export const formatSpan = (span: Span) => `${formatDay(span.from)} – ${formatDay(span.to - 1)}`

export type Snap = 'sprint' | 'day'

const sprintsBeforeToday = 2
const daysAhead = 365

// The sprints the plan shows: two before the current one (plus `earlier` more), up
// to a year ahead. After the team's last sprint, upcoming sprints follow
// in its length, and only those that end today or later are shown.
export function sprintWindow(iterations: Iteration[], today: Day, earlier = 0) {
  const all = datedSprints(iterations)
  const firstOpen = all.findIndex((sprint) => sprint.end >= today)
  const anchor = firstOpen < 0 ? all.length : firstOpen
  const from = Math.max(0, anchor - sprintsBeforeToday - earlier)
  const horizon = today + daysAhead
  const shown = all.slice(from).filter((sprint) => sprint.start <= horizon)

  const upcoming: Sprint[] = []
  const last = all.at(-1)
  if (last) {
    const length = last.end - last.start + 1
    for (let step = 1, start = last.end + 1; start <= horizon; step++, start += length) {
      const end = start + length - 1
      if (end >= today) upcoming.push({ key: keyOf(start), name: nextSprintName(last.name, step), start, end })
    }
  }
  return { sprints: [...shown, ...upcoming], hasEarlier: from > 0 }
}

// The plan's columns: every sprint is equally wide, so days scale to each sprint's length.
export interface Grid {
  sprints: Sprint[]
  columnWidth: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

// Where a day starts. A day between two sprints starts at the next one, and days
// outside the window sit at its edges.
export function xOfDay({ sprints, columnWidth }: Grid, day: Day) {
  for (let index = 0; index < sprints.length; index++) {
    const sprint = sprints[index]
    if (day > sprint.end) continue
    if (day <= sprint.start) return index * columnWidth
    return (index + (day - sprint.start) / (sprint.end - sprint.start + 1)) * columnWidth
  }
  return sprints.length * columnWidth
}

// The start of sprint `index`, or the day after the last sprint.
export function edgeDay({ sprints }: Grid, index: number): Day {
  const last = sprints.at(-1)
  if (!last) return 0
  return index < sprints.length ? sprints[Math.max(0, index)].start : last.end + 1
}

// The day edge nearest to `x`.
export function dayAtX(grid: Grid, x: number): Day {
  const { sprints, columnWidth } = grid
  if (sprints.length === 0) return 0
  const index = clamp(Math.floor(x / columnWidth), 0, sprints.length - 1)
  const sprint = sprints[index]
  const length = sprint.end - sprint.start + 1
  return sprint.start + clamp(Math.round(((x - index * columnWidth) / columnWidth) * length), 0, length)
}

// The sprint edge nearest to `x`, as a column index from 0 to the number of sprints.
const edgeIndexAtX = ({ sprints, columnWidth }: Grid, x: number) => clamp(Math.round(x / columnWidth), 0, sprints.length)

const snapX = (grid: Grid, x: number, snap: Snap) => (snap === 'day' ? dayAtX(grid, x) : edgeDay(grid, edgeIndexAtX(grid, x)))

// The span moved by `dx` pixels. Snapping to sprints keeps its length in whole
// sprints; snapping to days keeps its length in days.
export function moveSpan(grid: Grid, span: Span, dx: number, snap: Snap): Span {
  const left = xOfDay(grid, span.from)
  if (snap === 'day') {
    const from = dayAtX(grid, left + dx)
    return { from, to: from + (span.to - span.from) }
  }
  const count = Math.max(1, Math.round((xOfDay(grid, span.to) - left) / grid.columnWidth))
  const first = clamp(Math.round((left + dx) / grid.columnWidth), 0, Math.max(0, grid.sprints.length - count))
  return { from: edgeDay(grid, first), to: edgeDay(grid, Math.min(first + count, grid.sprints.length)) }
}

// Several spans moved together by `dx` pixels (D97). They all shift by the same number
// of days, or of whole sprints, and stop together when the first one reaches an end of
// the plan. A shift of no sprints leaves every date alone. `grabbed` is the one under
// the pointer, which is the one that snaps to a day.
export function moveSpans(grid: Grid, spans: Span[], grabbed: Span, dx: number, snap: Snap): Span[] {
  if (spans.length < 2) return spans.map((span) => moveSpan(grid, span, dx, snap))
  const { sprints, columnWidth } = grid
  if (snap === 'day') {
    const left = xOfDay(grid, grabbed.from)
    const back = edgeDay(grid, 0) - Math.min(...spans.map((span) => span.from))
    const ahead = edgeDay(grid, sprints.length) - Math.max(...spans.map((span) => span.to))
    const shift = clamp(dayAtX(grid, left + dx) - dayAtX(grid, left), Math.min(0, back), Math.max(0, ahead))
    return spans.map((span) => ({ from: span.from + shift, to: span.to + shift }))
  }
  const columns = spans.map((span) => ({ from: xOfDay(grid, span.from) / columnWidth, to: xOfDay(grid, span.to) / columnWidth }))
  const back = -Math.floor(Math.min(...columns.map((column) => column.from)))
  const ahead = Math.floor(sprints.length - Math.max(...columns.map((column) => column.to)))
  const shift = clamp(Math.round(dx / columnWidth), back, ahead)
  return shift === 0 ? spans : spans.map((span) => moveSpan(grid, span, shift * columnWidth, 'sprint'))
}

// The span with one edge dragged by `dx` pixels, snapped to the nearest edge. It
// never gets shorter than one day, or one sprint when snapping to sprints.
export function resizeSpan(grid: Grid, span: Span, edge: 'from' | 'to', dx: number, snap: Snap): Span {
  const x = xOfDay(grid, span[edge]) + dx
  if (snap === 'day') {
    const day = dayAtX(grid, x)
    return edge === 'from' ? { ...span, from: Math.min(day, span.to - 1) } : { ...span, to: Math.max(day, span.from + 1) }
  }
  let index = edgeIndexAtX(grid, x)
  if (edge === 'from') {
    while (index > 0 && edgeDay(grid, index) >= span.to) index--
    return { ...span, from: Math.min(edgeDay(grid, index), span.to - 1) }
  }
  while (index < grid.sprints.length && edgeDay(grid, index) <= span.from) index++
  return { ...span, to: Math.max(edgeDay(grid, index), span.from + 1) }
}

// A new bar dropped at `x`: the sprint under it, or one sprint's length from the
// day under it.
export function spanAtX(grid: Grid, x: number, snap: Snap): Span | undefined {
  const { sprints, columnWidth } = grid
  if (sprints.length === 0) return undefined
  const sprint = sprints[clamp(Math.floor(x / columnWidth), 0, sprints.length - 1)]
  if (snap === 'sprint') return { from: sprint.start, to: sprint.end + 1 }
  const from = snapX(grid, x, 'day')
  return { from, to: from + (sprint.end - sprint.start + 1) }
}

export interface PlacedBar {
  id: number
  span: Span
}

const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to

// The first row at or below `row` where `span` overlaps none of `others`.
export function freeRow(others: { span: Span; row: number }[], span: Span, row: number) {
  let candidate = Math.max(0, row)
  while (others.some((other) => other.row === candidate && overlaps(other.span, span))) candidate++
  return candidate
}

const byPlace = (a: PlacedBar & { row: number }, b: PlacedBar & { row: number }) => a.row - b.row || a.span.from - b.span.from || a.id - b.id

// The rows after the `moved` bars are put in their new rows, at their new spans. A bar
// they overlap there slides down a row, and so does any bar that one then overlaps;
// the rest keep their row. A row a bar leaves stays empty.
export function insertRows(bars: (PlacedBar & { row: number })[], moved: (PlacedBar & { row: number })[]) {
  const ids = new Set(moved.map((bar) => bar.id))
  const placed: { span: Span; row: number }[] = []
  const rows = new Map<number, number>()
  for (const bar of [...[...moved].sort(byPlace), ...bars.filter((bar) => !ids.has(bar.id)).sort(byPlace)]) {
    const row = freeRow(placed, bar.span, bar.row)
    placed.push({ span: bar.span, row })
    rows.set(bar.id, row)
  }
  return rows
}

// Each bar's row. Bars with a saved row go first, top to bottom, and keep it
// when it's free; otherwise they take the first free row below. New bars follow
// by start date, from the top.
export function layoutRows(bars: PlacedBar[], saved: Record<number, number>) {
  const order = [...bars].sort(
    (a, b) => (saved[a.id] ?? Infinity) - (saved[b.id] ?? Infinity) || a.span.from - b.span.from || a.id - b.id,
  )
  const placed: { span: Span; row: number }[] = []
  const rows = new Map<number, number>()
  for (const bar of order) {
    const row = freeRow(placed, bar.span, saved[bar.id] ?? 0)
    placed.push({ span: bar.span, row })
    rows.set(bar.id, row)
  }
  return rows
}

// Percentage of the team's time per sprint, by sprint key.
export type Allocation = Record<string, number>

export const coveredSprints = (sprints: Sprint[], span: Span) => sprints.filter((sprint) => sprint.start < span.to && span.from <= sprint.end)

// The index of the sprint `day` falls in, or of the next one when it falls between sprints.
const sprintIndexOf = (sprints: Sprint[], day: Day) => {
  const index = sprints.findIndex((sprint) => day <= sprint.end)
  return index < 0 ? sprints.length : index
}

// The percentages after a bar changed from `before` to `after`. A move takes them
// along, sprint for sprint; then sprints the bar no longer covers lose theirs.
// Sprints outside the window are left alone.
export function reallocate(allocation: Allocation, sprints: Sprint[], before: Span, after: Span, move: boolean): Allocation {
  const index = new Map(sprints.map((sprint, position) => [sprint.key, position]))
  const offset = move ? sprintIndexOf(sprints, after.from) - sprintIndexOf(sprints, before.from) : 0
  const covered = new Set(coveredSprints(sprints, after).map((sprint) => sprint.key))

  const next: Allocation = {}
  for (const [key, percent] of Object.entries(allocation)) {
    const position = index.get(key)
    if (position === undefined) {
      next[key] = percent
      continue
    }
    const target = sprints[position + offset]
    if (target && covered.has(target.key)) next[target.key] = percent
  }
  return next
}

// The total per sprint, counting only bars that cover it.
export function sprintTotals(sprints: Sprint[], bars: { span: Span; allocation?: Allocation }[]) {
  const totals: Record<string, number> = {}
  for (const { span, allocation } of bars) {
    if (!allocation) continue
    for (const sprint of coveredSprints(sprints, span)) {
      const percent = allocation[sprint.key]
      if (percent !== undefined) totals[sprint.key] = (totals[sprint.key] ?? 0) + percent
    }
  }
  return totals
}

// "33", "33%" or "12,5". Empty clears it. Returns nothing for anything else.
export function parsePercent(text: string): { value: number | undefined } | undefined {
  const trimmed = text.trim().replace(/%$/, '').trim()
  if (trimmed === '') return { value: undefined }
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return undefined
  const value = Math.round(Number(trimmed.replace(',', '.')) * 10) / 10
  return value > 1000 ? undefined : { value }
}

export const formatPercent = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)}%`
