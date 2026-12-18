import { describe, expect, it } from 'vitest'
import type { IterationNode } from '../../../lib/azure-devops.ts'
import { dayOf } from '../../../lib/sprint-dates.ts'
import {
  deletable,
  deleteTargets,
  editProblem,
  folderOf,
  foldCount,
  isCurrent,
  lengthLabel,
  maxRounds,
  newSprintsDefaults,
  plannedSprints,
  projectRows,
  roundsOf,
  teamOrder,
  tickChanges,
  withChanges,
  yearCount,
  type NewSprintsForm,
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
  it('says whole weeks only when exact', () => {
    // Wednesday to Tuesday, 28 days.
    expect(lengthLabel(d('2026-12-09'), d('2027-01-05'))).toBe('4 weeks')
    // Monday to Friday: the weekend after it counts.
    expect(lengthLabel(d('2026-12-07'), d('2026-12-18'))).toBe('2 weeks')
    expect(lengthLabel(d('2026-12-07'), d('2026-12-11'))).toBe('1 week')
  })

  it('adds the days left over, and counts days under a week', () => {
    // Monday to Monday two weeks later, 15 days.
    expect(lengthLabel(d('2026-12-07'), d('2026-12-21'))).toBe('2 weeks + 1 day')
    // Monday to Wednesday a week later, 10 days.
    expect(lengthLabel(d('2026-12-07'), d('2026-12-16'))).toBe('1 week + 3 days')
    // Monday to Thursday.
    expect(lengthLabel(d('2026-12-07'), d('2026-12-10'))).toBe('4 days')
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

const noIp = { every: 4, weeks: 1, ending: '_IP', first: 4 }

describe('newSprintsDefaults', () => {
  it("continues from the project's last dated sprint", () => {
    expect(newSprintsDefaults(rows, d('2026-12-18'))).toEqual({
      count: 3,
      rounds: 1,
      weeks: 4,
      first: d('2027-01-06'),
      name: 'Sprint 4',
      ip: false,
      rhythm: noIp,
    })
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
    expect(newSprintsDefaults(withIp, d('2026-12-18'))).toMatchObject({ count: 3, weeks: 3, first: d('2027-04-08'), name: '27_06' })
  })

  it('starts today with two weeks when the project has no sprints', () => {
    expect(newSprintsDefaults([], d('2026-12-18'))).toEqual({
      count: 3,
      rounds: 1,
      weeks: 2,
      first: d('2026-12-18'),
      name: 'Sprint 1',
      ip: false,
      rhythm: noIp,
    })
  })

  // A planning-interval rhythm: 26_19IP, then 27_01 to 27_04 of three weeks and 27_05_IP.
  const pi = [
    row('26_19IP', '2026-12-31', '2027-01-06'),
    row('27_01', '2027-01-07', '2027-01-27'),
    row('27_02', '2027-01-28', '2027-02-17'),
    row('27_03', '2027-02-18', '2027-03-10'),
    row('27_04', '2027-03-11', '2027-03-31'),
    row('27_05_IP', '2027-04-01', '2027-04-07'),
  ]

  it('leaves IP sprints off, with the rhythm read from the last IP sprints', () => {
    expect(newSprintsDefaults(pi, d('2026-12-18'))).toMatchObject({ ip: false, rhythm: { every: 4, weeks: 1, ending: '_IP', first: 4 } })
  })

  it('places the next IP sprint so the rhythm carries on', () => {
    expect(newSprintsDefaults(pi.slice(0, 4), d('2026-12-18'))).toMatchObject({
      weeks: 3,
      name: '27_04',
      rhythm: { every: 4, weeks: 1, ending: 'IP', first: 1 },
    })
  })
})

describe('plannedSprints', () => {
  const form: NewSprintsForm = { count: 3, rounds: 1, weeks: 4, first: d('2027-01-06'), name: 'Sprint 4', ip: false, rhythm: noIp }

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

  it('keeps the count between 1 and 40', () => {
    expect(plannedSprints({ ...form, count: 99 }, [])).toHaveLength(40)
    expect(plannedSprints({ ...form, count: 0 }, [])).toHaveLength(1)
  })

  // A year of rounds from 27_06: 4 sprints of three weeks, then an IP week.
  const year: NewSprintsForm = { count: 3, rounds: 4, weeks: 3, first: d('2027-04-08'), name: '27_06', ip: true, rhythm: noIp }

  it('makes whole rounds, whatever the sprint count says', () => {
    expect(plannedSprints({ ...year, rounds: 1 }, []).map((sprint) => sprint.name)).toEqual(['27_06', '27_07', '27_08', '27_09', '27_10_IP'])
  })

  it('adds a short sprint after every four, which takes the next number, and starts at 01 in a new year', () => {
    const planned = plannedSprints(year, [])
    expect(planned.map((sprint) => sprint.name)).toEqual([
      '27_06', '27_07', '27_08', '27_09', '27_10_IP',
      '27_11', '27_12', '27_13', '27_14', '27_15_IP',
      '27_16', '27_17', '27_18', '27_19', '27_20_IP',
      '28_01', '28_02', '28_03', '28_04', '28_05_IP',
    ])
    expect(planned.filter((sprint) => sprint.ip).map((sprint) => sprint.name)).toEqual(['27_10_IP', '27_15_IP', '27_20_IP', '28_05_IP'])
    // 27_20_IP starts in 2027 and runs into 2028, so the first sprint of 2028 is the one after it.
    expect(planned[14]).toMatchObject({ start: d('2027-12-30'), end: d('2028-01-05') })
    expect(planned[15]).toMatchObject({ start: d('2028-01-06'), end: d('2028-01-26') })
    expect(planned.at(-1)).toMatchObject({ start: d('2028-03-30'), end: d('2028-04-05') })
  })

  it('first finishes a round the project is partway through, which counts as one', () => {
    const planned = plannedSprints({ ...year, rounds: 2, rhythm: { ...noIp, first: 2 } }, [])
    expect(planned.map((sprint) => sprint.name)).toEqual(['27_06', '27_07', '27_08_IP', '27_09', '27_10', '27_11', '27_12', '27_13_IP'])
  })

  it('makes the first new sprint the short one when the round only lacks it', () => {
    const planned = plannedSprints({ ...year, rounds: 1, rhythm: { ...noIp, first: 0 } }, [])
    expect(planned.map(({ name, start, end }) => [name, start, end])).toEqual([['27_06_IP', d('2027-04-08'), d('2027-04-14')]])
  })

  it('keeps rounds within 40 sprints', () => {
    expect(maxRounds(year)).toBe(8)
    expect(plannedSprints({ ...year, rounds: 99 }, [])).toHaveLength(40)
  })

  it('knows short sprints that exist', () => {
    expect(plannedSprints({ ...year, rounds: 1 }, ['27_10_ip']).map((sprint) => sprint.status)).toEqual(['new', 'new', 'new', 'new', 'exists'])
  })

  it('keeps counting names that do not begin with their year', () => {
    const plain = { ...form, count: 4, weeks: 2, first: d('2027-12-01'), name: 'Sprint 18' }
    expect(plannedSprints(plain, []).map((sprint) => sprint.name)).toEqual(['Sprint 18', 'Sprint 19', 'Sprint 20', 'Sprint 21'])
    expect(plannedSprints({ ...plain, name: '26_10' }, []).map((sprint) => sprint.name)).toEqual(['26_10', '26_11', '26_12', '26_13'])
  })
})

describe('yearCount and roundsOf', () => {
  const year: NewSprintsForm = { count: 3, rounds: 1, weeks: 3, first: d('2027-04-08'), name: '27_06', ip: true, rhythm: noIp }

  it('counts the rounds, or without short sprints the sprints, that fit in 52 weeks', () => {
    // A round is 4 × 3 + 1 = 13 weeks, so 4 fill the year exactly.
    expect(yearCount(year)).toBe(4)
    expect(yearCount({ ...year, rhythm: { ...noIp, every: 5 } })).toBe(3)
    expect(yearCount({ ...year, weeks: 2, ip: false })).toBe(26)
  })

  it('groups the sprints by round, the first partial when it finishes one', () => {
    const partway = { ...year, rounds: 2, rhythm: { ...noIp, first: 2 } }
    const rounds = roundsOf(plannedSprints(partway, []), partway)
    expect(rounds.map((round) => [round.partial, round.sprints.map((sprint) => sprint.name)])).toEqual([
      [true, ['27_06', '27_07', '27_08_IP']],
      [false, ['27_09', '27_10', '27_11', '27_12', '27_13_IP']],
    ])
    expect(roundsOf(plannedSprints(year, []), year).map((round) => round.partial)).toEqual([false])
  })
})

describe('deleteTargets', () => {
  it("offers the project's other sprints and picks the next one", () => {
    const { targets, initial } = deleteTargets(rows, [rows[1]])
    expect(targets.map((target) => target.name)).toEqual(['Sprint 1', 'Sprint 3', 'Backlog'])
    expect(initial?.name).toBe('Sprint 3')
  })

  it('picks the last dated sprint when the deleted one is the last', () => {
    expect(deleteTargets(rows, [rows[2]]).initial?.name).toBe('Sprint 2')
  })

  it('leaves out every deleted sprint and picks the one after the last of them', () => {
    const { targets, initial } = deleteTargets(rows, [rows[0], rows[1]])
    expect(targets.map((target) => target.name)).toEqual(['Sprint 3', 'Backlog'])
    expect(initial?.name).toBe('Sprint 3')
  })

  it('picks the last dated sprint left when the deleted ones include the last', () => {
    expect(deleteTargets(rows, [rows[1], rows[2]]).initial?.name).toBe('Sprint 1')
  })
})

describe('deletable', () => {
  it('leaves out past sprints', () => {
    expect(deletable(rows, d('2026-12-18')).map((row) => row.name)).toEqual(['Sprint 3', 'Backlog'])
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

  // Before every sprint in the grid, so none is past.
  const today = d('2026-12-01')

  it('flips the clicked sprint for that team', () => {
    expect(tickChanges(grid, 'Data', 'id-B', today)).toEqual([{ id: 'id-B', name: 'B', team: 'Data', on: true }])
    expect(tickChanges(grid, 'Data', 'id-A', today)).toEqual([{ id: 'id-A', name: 'A', team: 'Data', on: false }])
  })

  it("with Shift, gives the range from the earlier click the clicked sprint's new value, leaving out those that have it", () => {
    const changes = tickChanges(grid, 'Data', 'id-D', today, { id: 'id-A', team: 'Data' })
    expect(changes.map((change) => [change.name, change.on])).toEqual([
      ['B', true],
      ['D', true],
    ])
    // Upwards works the same.
    expect(tickChanges(grid, 'Data', 'id-A', today, { id: 'id-C', team: 'Data' }).map((change) => change.name)).toEqual(['A', 'C'])
  })

  it("ignores an earlier click in another team's column", () => {
    expect(tickChanges(grid, 'Data', 'id-D', today, { id: 'id-A', team: 'Ops' })).toHaveLength(1)
  })

  it('never unticks a past sprint, alone or in a range, but still ticks one', () => {
    // A and B have ended; C is current.
    const later = d('2027-02-01')
    expect(tickChanges(grid, 'Data', 'id-A', later)).toEqual([])
    expect(tickChanges(grid, 'Data', 'id-C', later, { id: 'id-A', team: 'Data' }).map((change) => change.name)).toEqual(['C'])
    expect(tickChanges(grid, 'Data', 'id-B', later)).toEqual([{ id: 'id-B', name: 'B', team: 'Data', on: true }])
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
