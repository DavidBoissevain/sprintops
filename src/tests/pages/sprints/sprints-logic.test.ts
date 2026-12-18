import { describe, expect, it } from 'vitest'
import type { IterationNode } from '../../../lib/azure-devops.ts'
import { dayOf } from '../../../lib/sprint-dates.ts'
import {
  deleteTargets,
  editProblem,
  folderOf,
  foldCount,
  isCurrent,
  lengthLabel,
  newSprintsDefaults,
  plannedSprints,
  projectRows,
  teamOrder,
  tickChanges,
  withChanges,
  type SprintRow,
} from '../../../pages/sprints/sprints-logic.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const at = (date: string) => `${date}T00:00:00Z`

const node = (name: string, start?: string, end?: string, extra: Partial<IterationNode> = {}): IterationNode => ({
  id: 1,
  identifier: `id-${name}`,
  name,
  path: `\\Fabrikam\\Iteration\\${name}`,
  attributes: start && end ? { startDate: at(start), finishDate: at(end) } : undefined,
  ...extra,
})

// Four-week sprints from 2026-10-14 to 2027-01-05, out of order, with an
// undated node.
const root = node('Fabrikam', undefined, undefined, {
  children: [
    node('Sprint 3', '2026-12-09', '2027-01-05'),
    node('Sprint 1', '2026-10-14', '2026-11-10'),
    node('Sprint 2', '2026-11-11', '2026-12-08'),
    node('Backlog'),
  ],
})
const usedBy = { 'id-Sprint 3': ['Data team', 'Platform team'], 'id-Sprint 2': ['Platform team'] }
const rows = projectRows(root, 'Fabrikam', usedBy)

describe('projectRows', () => {
  it('sorts by start date, puts sprints without dates last, and knows the teams', () => {
    expect(rows.map((row) => row.name)).toEqual(['Sprint 1', 'Sprint 2', 'Sprint 3', 'Backlog'])
    expect(rows[2]).toMatchObject({ path: 'Sprint 3', iterationPath: 'Fabrikam\\Sprint 3', teams: ['Data team', 'Platform team'] })
    expect(rows[0].teams).toEqual([])
  })

  it('lists the sprints inside folders with the folder in the path, and leaves the folders out', () => {
    const tree = node('Fabrikam', undefined, undefined, {
      children: [
        node('2027', '2027-01-01', '2027-12-31', { hasChildren: true, children: [node('Sprint 9', '2027-01-06', '2027-02-02')] }),
        node('Sprint 8', '2026-12-09', '2027-01-05'),
      ],
    })
    const found = projectRows(tree, 'Fabrikam', {})
    expect(found.map((row) => row.path)).toEqual(['Sprint 8', '2027\\Sprint 9'])
    expect(found[1].iterationPath).toBe('Fabrikam\\2027\\Sprint 9')
    expect(folderOf(found[1].path)).toBe('2027')
    expect(folderOf(found[0].path)).toBe('')
  })
})

describe('foldCount and isCurrent', () => {
  it('keeps two sprints before the first one that has not ended', () => {
    expect(foldCount(rows, d('2026-12-18'))).toBe(0)
    // All three have ended: the last two stay, and the sprint without dates never folds.
    expect(foldCount(rows, d('2027-03-01'))).toBe(1)
  })

  it('marks the sprint today falls in', () => {
    expect(rows.map((row) => isCurrent(row, d('2026-12-18')))).toEqual([false, false, true, false])
  })
})

describe('lengthLabel', () => {
  it('rounds to whole weeks when close, else counts days', () => {
    expect(lengthLabel(d('2026-12-09'), d('2027-01-05'))).toBe('4 weeks')
    expect(lengthLabel(d('2026-12-07'), d('2026-12-18'))).toBe('2 weeks')
    expect(lengthLabel(d('2026-12-07'), d('2026-12-16'))).toBe('10 days')
    expect(lengthLabel(d('2026-12-07'), d('2026-12-07'))).toBe('1 day')
  })
})

const row = (name: string, start: string, end: string, teams: string[] = []): SprintRow => ({
  id: `id-${name}`,
  name,
  start: d(start),
  end: d(end),
  path: name,
  iterationPath: `Fabrikam\\${name}`,
  teams,
})

describe('newSprintsDefaults', () => {
  it("continues from the project's last dated sprint", () => {
    expect(newSprintsDefaults(rows, d('2026-12-18'))).toEqual({ count: 3, weeks: 4, first: d('2027-01-06'), name: 'Sprint 4' })
  })

  it('keeps zero padding in the next name', () => {
    expect(newSprintsDefaults([row('S09', '2026-12-01', '2026-12-14')], d('2026-12-18'))).toMatchObject({ weeks: 2, name: 'S10' })
  })

  it('takes the usual length, not a short sprint at the end, and drops its ending from the name', () => {
    const withIp = [
      row('27_03', '2027-02-18', '2027-03-10'),
      row('27_04', '2027-03-11', '2027-03-31'),
      row('27_05_IP', '2027-04-01', '2027-04-07'),
    ]
    expect(newSprintsDefaults(withIp, d('2026-12-18'))).toEqual({ count: 3, weeks: 3, first: d('2027-04-08'), name: '27_06' })
  })

  it('starts today with two weeks when the project has no sprints', () => {
    expect(newSprintsDefaults([], d('2026-12-18'))).toEqual({ count: 3, weeks: 2, first: d('2026-12-18'), name: 'Sprint 1' })
  })
})

describe('plannedSprints', () => {
  const form = { count: 3, weeks: 4, first: d('2027-01-06'), name: 'Sprint 4' }

  it('makes sprints back to back, counting the name up', () => {
    const planned = plannedSprints(form, [])
    expect(planned.map(({ name, start, end }) => [name, start, end])).toEqual([
      ['Sprint 4', d('2027-01-06'), d('2027-02-02')],
      ['Sprint 5', d('2027-02-03'), d('2027-03-02')],
      ['Sprint 6', d('2027-03-03'), d('2027-03-30')],
    ])
  })

  it('knows names that exist, regardless of case', () => {
    expect(plannedSprints(form, ['sprint 4', 'SPRINT 6']).map((sprint) => sprint.status)).toEqual(['exists', 'new', 'exists'])
  })

  it('keeps the count between 1 and 12', () => {
    expect(plannedSprints({ ...form, count: 40 }, [])).toHaveLength(12)
    expect(plannedSprints({ ...form, count: 0 }, [])).toHaveLength(1)
  })
})

describe('deleteTargets', () => {
  it("offers the project's other sprints and picks the next one", () => {
    const { targets, initial } = deleteTargets(rows, rows[1])
    expect(targets.map((target) => target.name)).toEqual(['Sprint 1', 'Sprint 3', 'Backlog'])
    expect(initial?.name).toBe('Sprint 3')
  })

  it('picks the last dated sprint when the deleted one is the last', () => {
    expect(deleteTargets(rows, rows[2]).initial?.name).toBe('Sprint 2')
  })
})

describe('editProblem', () => {
  it('refuses an empty name and an end before the start', () => {
    expect(editProblem('  ', d('2027-01-01'), d('2027-01-02'))).toBeDefined()
    expect(editProblem('Sprint 4', d('2027-01-02'), d('2027-01-01'))).toBeDefined()
    expect(editProblem('Sprint 4', d('2027-01-01'), d('2027-01-01'))).toBeUndefined()
  })
})

describe('teamOrder', () => {
  it('puts your team first and the rest by name', () => {
    expect(teamOrder(['Ops', 'Data', 'Platform', 'Mobile'], 'Platform')).toEqual(['Platform', 'Data', 'Mobile', 'Ops'])
  })
})

describe('tickChanges and withChanges', () => {
  const grid = [
    row('A', '2027-01-01', '2027-01-14', ['Data']),
    row('B', '2027-01-15', '2027-01-28'),
    row('C', '2027-01-29', '2027-02-11', ['Data']),
    row('D', '2027-02-12', '2027-02-25'),
  ]

  it('flips the clicked sprint for that team', () => {
    expect(tickChanges(grid, 'Data', 'id-B')).toEqual([{ id: 'id-B', name: 'B', team: 'Data', on: true }])
    expect(tickChanges(grid, 'Data', 'id-A')).toEqual([{ id: 'id-A', name: 'A', team: 'Data', on: false }])
  })

  it("with Shift, gives the range from the earlier click the clicked sprint's new value, leaving out those that have it", () => {
    const changes = tickChanges(grid, 'Data', 'id-D', { id: 'id-A', team: 'Data' })
    expect(changes.map((change) => [change.name, change.on])).toEqual([
      ['B', true],
      ['D', true],
    ])
    // Upwards works the same.
    expect(tickChanges(grid, 'Data', 'id-A', { id: 'id-C', team: 'Data' }).map((change) => change.name)).toEqual(['A', 'C'])
  })

  it("ignores an earlier click in another team's column", () => {
    expect(tickChanges(grid, 'Data', 'id-D', { id: 'id-A', team: 'Ops' })).toHaveLength(1)
  })

  it('shows the changes on the rows before they are sent', () => {
    const changed = withChanges(grid, [
      { id: 'id-B', name: 'B', team: 'Ops', on: true },
      { id: 'id-B', name: 'B', team: 'Data', on: true },
      { id: 'id-A', name: 'A', team: 'Data', on: false },
    ])
    expect(changed.map((sprint) => sprint.teams)).toEqual([[], ['Data', 'Ops'], ['Data'], []])
    expect(withChanges(grid, [])).toBe(grid)
  })
})
