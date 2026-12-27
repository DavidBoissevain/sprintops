import { describe, expect, it } from 'vitest'
import type { Iteration } from '../../../lib/azure-devops.ts'
import { datedSprints, dayOf, isoOf, keyOf, nextSprintName } from '../../../lib/sprint-dates.ts'
import {
  coveredSprints,
  dayAtX,
  insertRows,
  layoutRows,
  moveSpan,
  moveSpans,
  parsePercent,
  reallocate,
  resizeSpan,
  spanAtX,
  sprintTotals,
  sprintWindow,
  xOfDay,
  type Grid,
} from '../../../pages/plan/plan-layout.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const iteration = (name: string, start: string, finish: string): Iteration => ({
  id: name,
  name,
  path: `Project\\${name}`,
  attributes: { startDate: `${start}T00:00:00Z`, finishDate: `${finish}T00:00:00Z` },
})

// Three-week sprints from Monday 2 November 2026.
const iterations = [
  iteration('Sprint 1', '2026-11-02', '2026-11-22'),
  iteration('Sprint 2', '2026-11-23', '2026-12-13'),
  iteration('Sprint 3', '2026-12-14', '2027-01-03'),
  iteration('Sprint 4', '2027-01-04', '2027-01-24'),
]

describe('dates', () => {
  it('reads a date stored as 23:00 UTC the day before as its own day', () => {
    expect(dayOf('2027-01-03T23:00:00Z')).toBe(d('2027-01-04'))
    expect(dayOf('2027-01-04T00:00:00Z')).toBe(d('2027-01-04'))
  })

  it('writes midnight UTC', () => {
    expect(isoOf(d('2027-01-04'))).toBe('2027-01-04T00:00:00Z')
    expect(keyOf(d('2027-01-04'))).toBe('2027-01-04')
  })
})

describe('nextSprintName', () => {
  it.each([
    ['Sprint 18', 1, 'Sprint 19'],
    ['26_09', 1, '26_10'],
    ['Sprint 09', 2, 'Sprint 11'],
    ['Sprint 3 (team)', 1, 'Sprint 4 (team)'],
    ['Planning', 2, 'Planning +2'],
  ])('follows %s with step %i as %s', (name, step, next) => {
    expect(nextSprintName(name, step)).toBe(next)
  })
})

describe('sprintWindow', () => {
  it('starts two sprints before the current one and adds upcoming sprints in the same length', () => {
    const { sprints, hasEarlier } = sprintWindow(iterations, d('2027-01-10'))
    expect(sprints.map((sprint) => sprint.name).slice(0, 4)).toEqual(['Sprint 2', 'Sprint 3', 'Sprint 4', 'Sprint 5'])
    expect(sprints[3]).toMatchObject({ start: d('2027-01-25'), end: d('2027-02-14') })
    expect(sprints[3].iteration).toBeUndefined()
    // The last one is the sprint a year from today.
    expect(sprints.at(-1)!.start).toBeLessThanOrEqual(d('2027-01-10') + 365)
    expect(sprints.at(-1)!.end).toBeGreaterThanOrEqual(d('2027-01-10') + 365)
    expect(hasEarlier).toBe(true)
  })

  it('shows earlier sprints when asked', () => {
    expect(sprintWindow(iterations, d('2027-01-10'), 1).sprints[0].name).toBe('Sprint 1')
  })

  it('shows the last two sprints and upcoming ones from today when the team has none ahead', () => {
    const { sprints } = sprintWindow(iterations, d('2027-06-01'))
    expect(sprints.slice(0, 2).map((sprint) => sprint.name)).toEqual(['Sprint 3', 'Sprint 4'])
    expect(sprints[2].end).toBeGreaterThanOrEqual(d('2027-06-01'))
    expect(sprints[2].iteration).toBeUndefined()
  })

  it('is empty without dated sprints', () => {
    expect(sprintWindow([{ ...iterations[0], attributes: {} }], d('2027-01-10')).sprints).toEqual([])
  })
})

describe('grid', () => {
  // A one-week sprint next to a three-week one, each 210 px wide.
  const grid: Grid = {
    sprints: datedSprints([iteration('Short', '2026-11-02', '2026-11-08'), iteration('Long', '2026-11-09', '2026-11-29')]),
    columnWidth: 210,
  }

  it('scales days to each sprint', () => {
    expect(xOfDay(grid, d('2026-11-02'))).toBe(0)
    expect(xOfDay(grid, d('2026-11-03'))).toBe(30)
    expect(xOfDay(grid, d('2026-11-09'))).toBe(210)
    expect(xOfDay(grid, d('2026-11-10'))).toBe(220)
    expect(xOfDay(grid, d('2026-11-30'))).toBe(420)
    expect(xOfDay(grid, d('2026-10-01'))).toBe(0)
  })

  it('finds the day edge nearest to a point', () => {
    expect(dayAtX(grid, 44)).toBe(d('2026-11-03'))
    expect(dayAtX(grid, 216)).toBe(d('2026-11-10'))
    expect(dayAtX(grid, 999)).toBe(d('2026-11-30'))
  })
})

describe('moving and resizing', () => {
  const grid: Grid = { sprints: datedSprints(iterations), columnWidth: 210 }
  const sprint2 = { from: d('2026-11-23'), to: d('2026-12-14') }

  it('moves by whole sprints, snapping to the nearest', () => {
    expect(moveSpan(grid, sprint2, 120, 'sprint')).toEqual({ from: d('2026-12-14'), to: d('2027-01-04') })
    expect(moveSpan(grid, sprint2, 90, 'sprint')).toEqual(sprint2)
    expect(moveSpan(grid, sprint2, -999, 'sprint')).toEqual({ from: d('2026-11-02'), to: d('2026-11-23') })
  })

  it('snaps a bar that starts mid-sprint to the nearest sprint edge, keeping its length in whole sprints', () => {
    // 9 Nov to 6 Dec is a third into Sprint 1 and four weeks long: one sprint, from Sprint 1.
    expect(moveSpan(grid, { from: d('2026-11-09'), to: d('2026-12-07') }, 0, 'sprint')).toEqual({
      from: d('2026-11-02'),
      to: d('2026-11-23'),
    })
  })

  it('moves by days, keeping its length', () => {
    expect(moveSpan(grid, sprint2, 30, 'day')).toEqual({ from: d('2026-11-26'), to: d('2026-12-17') })
  })

  it('resizes to sprint edges, never below one sprint', () => {
    expect(resizeSpan(grid, sprint2, 'to', 210, 'sprint')).toEqual({ from: sprint2.from, to: d('2027-01-04') })
    expect(resizeSpan(grid, sprint2, 'to', -300, 'sprint')).toEqual(sprint2)
    expect(resizeSpan(grid, sprint2, 'from', 300, 'sprint')).toEqual(sprint2)
    expect(resizeSpan(grid, sprint2, 'from', -210, 'sprint')).toEqual({ from: d('2026-11-02'), to: sprint2.to })
  })

  it('resizes to the nearest sprint edge', () => {
    const twoSprints = { from: sprint2.from, to: d('2027-01-04') }
    expect(resizeSpan(grid, sprint2, 'to', 100, 'sprint')).toEqual(sprint2)
    expect(resizeSpan(grid, sprint2, 'to', 110, 'sprint')).toEqual(twoSprints)
    expect(resizeSpan(grid, twoSprints, 'to', -100, 'sprint')).toEqual(twoSprints)
    expect(resizeSpan(grid, twoSprints, 'to', -110, 'sprint')).toEqual(sprint2)
    expect(resizeSpan(grid, sprint2, 'from', -100, 'sprint')).toEqual(sprint2)
    expect(resizeSpan(grid, sprint2, 'from', -110, 'sprint')).toEqual({ from: d('2026-11-02'), to: sprint2.to })
  })

  it('resizes by days, never below one day', () => {
    expect(resizeSpan(grid, sprint2, 'to', -20, 'day')).toEqual({ from: sprint2.from, to: d('2026-12-12') })
    expect(resizeSpan(grid, sprint2, 'to', -999, 'day')).toEqual({ from: sprint2.from, to: sprint2.from + 1 })
  })

  it('places a new bar on the sprint under the pointer, or from the day under it', () => {
    expect(spanAtX(grid, 250, 'sprint')).toEqual(sprint2)
    expect(spanAtX(grid, 250, 'day')).toEqual({ from: d('2026-11-27'), to: d('2026-12-18') })
  })
})

describe('moving bars together', () => {
  const grid: Grid = { sprints: datedSprints(iterations), columnWidth: 210 }
  const sprint1 = { from: d('2026-11-02'), to: d('2026-11-23') }
  const sprint2 = { from: d('2026-11-23'), to: d('2026-12-14') }
  const sprint3 = { from: d('2026-12-14'), to: d('2027-01-04') }
  const sprint4 = { from: d('2027-01-04'), to: d('2027-01-25') }
  // 9 Nov to 6 Dec, off the sprint edges.
  const loose = { from: d('2026-11-09'), to: d('2026-12-07') }

  it('shifts them by the same number of sprints', () => {
    expect(moveSpans(grid, [sprint1, sprint2], sprint2, 200, 'sprint')).toEqual([sprint2, sprint3])
  })

  it('stops them together at either end of the plan', () => {
    expect(moveSpans(grid, [sprint2, sprint3], sprint2, 999, 'sprint')).toEqual([sprint3, sprint4])
    expect(moveSpans(grid, [sprint2, sprint3], sprint3, -999, 'sprint')).toEqual([sprint1, sprint2])
    expect(moveSpans(grid, [sprint2, sprint3], sprint2, 9999, 'day')).toEqual([sprint3, sprint4])
    expect(moveSpans(grid, [sprint2, sprint3], sprint3, -9999, 'day')).toEqual([sprint1, sprint2])
  })

  it('leaves every date alone without a shift, also of a bar off the sprint edges', () => {
    expect(moveSpans(grid, [loose, sprint3], sprint3, 60, 'sprint')).toEqual([loose, sprint3])
  })

  it('shifts them by the same number of days', () => {
    expect(moveSpans(grid, [loose, sprint2], sprint2, 30, 'day')).toEqual([
      { from: d('2026-11-12'), to: d('2026-12-10') },
      { from: d('2026-11-26'), to: d('2026-12-17') },
    ])
  })

  it('moves a bar on its own as before', () => {
    expect(moveSpans(grid, [loose], loose, 0, 'sprint')).toEqual([moveSpan(grid, loose, 0, 'sprint')])
  })
})

describe('layoutRows', () => {
  const bar = (id: number, from: string, to: string) => ({ id, span: { from: d(from), to: d(to) } })

  it('keeps saved rows and moves a bar that collides to the next free row', () => {
    const rows = layoutRows(
      [bar(1, '2026-11-02', '2026-12-14'), bar(2, '2026-11-23', '2027-01-04'), bar(3, '2027-01-04', '2027-01-25')],
      { 1: 0, 2: 0, 3: 0 },
    )
    expect(Object.fromEntries(rows)).toEqual({ 1: 0, 2: 1, 3: 0 })
  })

  it('puts new bars in the first free row from the top', () => {
    const rows = layoutRows([bar(1, '2026-11-02', '2026-12-14'), bar(2, '2026-11-23', '2027-01-04')], { 1: 2 })
    expect(Object.fromEntries(rows)).toEqual({ 1: 2, 2: 0 })
  })
})

describe('insertRows', () => {
  const bar = (id: number, from: string, to: string, row: number) => ({ id, span: { from: d(from), to: d(to) }, row })
  const a = bar(1, '2026-11-02', '2026-12-14', 0)
  const b = bar(2, '2026-11-02', '2026-12-14', 1)
  const c = bar(3, '2026-11-23', '2026-12-14', 2)

  it('puts a bar above others, pushing the ones it overlaps down', () => {
    expect(Object.fromEntries(insertRows([a, b, c], [{ ...c, row: 0 }]))).toEqual({ 3: 0, 1: 1, 2: 2 })
  })

  it('puts a bar below the last one, leaving the others alone', () => {
    expect(Object.fromEntries(insertRows([a, b, c], [{ ...a, row: 3 }]))).toEqual({ 1: 3, 2: 1, 3: 2 })
  })

  it('leaves a bar in the target row alone when they do not overlap', () => {
    const later = bar(4, '2027-01-04', '2027-01-25', 0)
    expect(Object.fromEntries(insertRows([a, later], [{ ...a, row: 0 }]))).toEqual({ 1: 0, 4: 0 })
    expect(Object.fromEntries(insertRows([b, later], [{ ...b, row: 0 }]))).toEqual({ 2: 0, 4: 0 })
  })

  it('only pushes bars that overlap down the chain', () => {
    // C overlaps A; A pushed into row 1 overlaps B, which moves on; D in row 1 is clear of A.
    const d4 = bar(4, '2027-01-04', '2027-01-25', 1)
    expect(Object.fromEntries(insertRows([a, b, c, d4], [{ ...c, row: 0 }]))).toEqual({ 3: 0, 1: 1, 2: 2, 4: 1 })
  })

  it('keeps bars that move together in their own rows and pushes the others below them', () => {
    expect(Object.fromEntries(insertRows([a, b, c], [{ ...c, row: 1 }, { ...b, row: 0 }]))).toEqual({ 2: 0, 3: 1, 1: 2 })
  })

  it('separates moved bars that land on each other', () => {
    expect(Object.fromEntries(insertRows([a, b], [{ ...a, row: 0 }, { ...b, row: 0 }]))).toEqual({ 1: 0, 2: 1 })
  })
})

describe('percentages', () => {
  const sprints = datedSprints(iterations)
  const [s1, s2, s3, s4] = sprints.map((sprint) => sprint.key)
  const span = (first: number, last: number) => ({ from: sprints[first].start, to: sprints[last].end + 1 })

  it('moves them along with the bar', () => {
    expect(reallocate({ [s1]: 50, [s2]: 33 }, sprints, span(0, 1), span(2, 3), true)).toEqual({ [s3]: 50, [s4]: 33 })
  })

  it('drops them for sprints the bar no longer covers', () => {
    expect(reallocate({ [s1]: 50, [s2]: 33 }, sprints, span(0, 1), span(1, 1), false)).toEqual({ [s2]: 33 })
  })

  it('keeps them for sprints outside the window', () => {
    expect(reallocate({ '2020-01-06': 20, [s1]: 50 }, sprints, span(0, 0), span(1, 1), true)).toEqual({ '2020-01-06': 20, [s2]: 50 })
  })

  it('totals them per sprint, for bars that cover it', () => {
    expect(
      sprintTotals(sprints, [
        { span: span(0, 1), allocation: { [s1]: 50, [s2]: 33 } },
        { span: span(1, 2), allocation: { [s2]: 20, [s3]: 40 } },
        { span: span(3, 3), allocation: { [s1]: 99 } },
      ]),
    ).toEqual({ [s1]: 50, [s2]: 53, [s3]: 40 })
    expect(coveredSprints(sprints, span(1, 2)).map((sprint) => sprint.key)).toEqual([s2, s3])
  })

  it.each([
    ['33', 33],
    ['33%', 33],
    [' 12,5 % ', 12.5],
    ['', undefined],
  ])('reads %j as %j', (text, value) => {
    expect(parsePercent(text)).toEqual({ value })
  })

  it.each(['-5', 'abc', '5000'])('refuses %j', (text) => {
    expect(parsePercent(text)).toBeUndefined()
  })
})
