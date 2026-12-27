import { describe, expect, it } from 'vitest'
import type { Sprint } from '../../../lib/sprint-dates.ts'
import { barFrame, barMinWidth, barSegments, barsInBox, boxBetween, followPointer, weeks } from '../../../pages/plan/plan-geometry.ts'
import type { Grid } from '../../../pages/plan/plan-layout.ts'

// Two ten-day sprints, 100 pixels wide: ten pixels a day.
const sprints: Sprint[] = [
  { key: 'a', name: 'Sprint 1', start: 0, end: 9 },
  { key: 'b', name: 'Sprint 2', start: 10, end: 19 },
]
const grid: Grid = { sprints, columnWidth: 100 }
const box = { left: 50, right: 150, top: 10 }

describe('followPointer', () => {
  it('moves the whole bar, but not above the first row', () => {
    expect(followPointer('move', box, 20, -30, 200)).toEqual({ left: 70, right: 170, top: 0 })
  })

  it('stops a dragged start one minimum width before the end, and at the plan start', () => {
    expect(followPointer('from', box, 200, 0, 200)).toEqual({ ...box, left: 150 - barMinWidth })
    expect(followPointer('from', box, -100, 0, 200)).toEqual({ ...box, left: 0 })
  })

  it('stops a dragged end one minimum width after the start, and at the plan end', () => {
    expect(followPointer('to', box, -200, 0, 200)).toEqual({ ...box, right: 50 + barMinWidth })
    expect(followPointer('to', box, 100, 0, 200)).toEqual({ ...box, right: 200 })
  })
})

describe('weeks', () => {
  it('counts days under two weeks, and weeks from there', () => {
    expect(weeks({ from: 0, to: 1 })).toBe('1 day')
    expect(weeks({ from: 0, to: 13 })).toBe('13 days')
    expect(weeks({ from: 0, to: 14 })).toBe('2 weeks')
    expect(weeks({ from: 0, to: 25 })).toBe('4 weeks')
  })
})

describe('barFrame', () => {
  it('draws a bar inside its edges, so neighbours stay apart', () => {
    const first = barFrame(0, 100)
    const second = barFrame(100, 200)
    expect(first.left).toBeGreaterThan(0)
    expect(second.left).toBeGreaterThan(first.left + first.width)
  })

  it('draws a short bar as if it had the minimum width', () => {
    expect(barFrame(50, 52)).toEqual(barFrame(50, 50 + barMinWidth))
  })
})

describe('barSegments', () => {
  it('gives the pixels of each sprint a bar covers, with its percentage', () => {
    expect(barSegments(grid, sprints, { a: 50 }, { from: 5, to: 15 }, 50, 150)).toEqual([
      { key: 'a', sprintName: 'Sprint 1', left: 0, width: 50, percent: 50 },
      { key: 'b', sprintName: 'Sprint 2', left: 50, width: 50, percent: undefined },
    ])
  })

  it('leaves out sprints the bar does not reach', () => {
    expect(barSegments(grid, sprints, undefined, { from: 2, to: 6 }, 20, 60)).toEqual([
      { key: 'a', sprintName: 'Sprint 1', left: 0, width: 40, percent: undefined },
    ])
  })
})

describe('barsInBox', () => {
  const grid: Grid = {
    sprints: [
      { key: 'a', name: 'Sprint 1', start: 0, end: 9 },
      { key: 'b', name: 'Sprint 2', start: 10, end: 19 },
    ],
    columnWidth: 200,
  }
  // Drawn from 10 to 58 px down in the first row, and from 66 to 114 in the second.
  const bars = [
    { id: 1, span: { from: 0, to: 10 }, row: 0 },
    { id: 2, span: { from: 10, to: 20 }, row: 1 },
    { id: 3, span: { from: 30, to: 40 }, row: 0 },
  ]

  it('takes the bars the box touches, whichever way it was drawn', () => {
    expect(barsInBox(grid, bars, boxBetween({ x: 190, y: 50 }, { x: 210, y: 70 }))).toEqual([1, 2])
    expect(barsInBox(grid, bars, boxBetween({ x: 210, y: 70 }, { x: 190, y: 50 }))).toEqual([1, 2])
  })

  it('leaves out bars it misses, and bars outside the sprints shown', () => {
    expect(barsInBox(grid, bars, boxBetween({ x: 0, y: 59 }, { x: 400, y: 65 }))).toEqual([])
    expect(barsInBox(grid, bars, boxBetween({ x: 300, y: 0 }, { x: 400, y: 60 }))).toEqual([])
  })
})
