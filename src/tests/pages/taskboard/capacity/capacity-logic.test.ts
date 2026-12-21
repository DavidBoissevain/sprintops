import { describe, expect, it } from 'vitest'
import type { Identity } from '../../../../lib/azure-devops.ts'
import { dayOf } from '../../../../lib/sprint-dates.ts'
import type { BacklogNode } from '../../../../pages/backlog/backlog-tree.ts'
import {
  activitiesToSave,
  addablePeople,
  daysOfRanges,
  hoursEditable,
  hoursPerDay,
  inOrder,
  memberStats,
  mergeDaysOff,
  offDaysIn,
  paintRange,
  rangesOf,
  sprintDays,
  sprintRange,
  teamHours,
  weekdayNumbers,
  weekdayOf,
  withHoursPerDay,
  withoutMember,
  type MemberCapacity,
} from '../../../../pages/taskboard/capacity/capacity-logic.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const at = (date: string) => `${date}T00:00:00Z`
const range = (start: string, end = start) => ({ start: at(start), end: at(end) })
const weekdays = [1, 2, 3, 4, 5]

// A sprint from Thursday 10 to Wednesday 30 December 2026.
const sprint = sprintDays(d('2026-12-10'), d('2026-12-30'), weekdays)

const person = (id: string, displayName: string): Identity => ({ id, displayName, uniqueName: `${id}@example.com` })
const member = (id: string, displayName: string, extra: Partial<MemberCapacity> = {}): MemberCapacity => ({
  person: person(id, displayName),
  activities: [{ name: '', capacityPerDay: 8 }],
  daysOff: [],
  ...extra,
})

describe('days', () => {
  it('knows the weekday of a day', () => {
    expect(weekdayOf(d('2026-12-10'))).toBe(4)
    expect(weekdayOf(d('2026-12-13'))).toBe(0)
  })

  it('reads the working days from team settings, Monday to Friday when missing', () => {
    expect(weekdayNumbers(['monday', 'Tuesday', 'nonsense'])).toEqual([1, 2])
    expect(weekdayNumbers(undefined)).toEqual(weekdays)
    expect(weekdayNumbers([])).toEqual(weekdays)
  })

  it('lists a sprint’s working days', () => {
    expect(sprint).toHaveLength(15)
    expect(sprint[0]).toBe(d('2026-12-10'))
    expect(sprint[2]).toBe(d('2026-12-14'))
    expect(sprint.at(-1)).toBe(d('2026-12-30'))
  })

  it('gives a sprint’s first and last day, or nothing without dates', () => {
    const iteration = { id: '1', name: '26_18', path: 'p', attributes: { startDate: at('2026-12-10'), finishDate: at('2026-12-30') } }
    expect(sprintRange(iteration)).toEqual({ start: d('2026-12-10'), end: d('2026-12-30') })
    expect(sprintRange({ ...iteration, attributes: {} })).toBeUndefined()
  })
})

describe('ranges', () => {
  it('covers every calendar day of a range', () => {
    expect(daysOfRanges([range('2026-12-11', '2026-12-14')])).toEqual(new Set([d('2026-12-11'), d('2026-12-12'), d('2026-12-13'), d('2026-12-14')]))
  })

  it('joins a Friday and the Monday after into one range, but not over a working day', () => {
    expect(rangesOf([d('2026-12-11'), d('2026-12-14')], weekdays)).toEqual([range('2026-12-11', '2026-12-14')])
    expect(rangesOf([d('2026-12-14'), d('2026-12-16')], weekdays)).toEqual([range('2026-12-14'), range('2026-12-16')])
    expect(rangesOf([], weekdays)).toEqual([])
  })

  it('round-trips the days off of a sprint', () => {
    const off = new Set([d('2026-12-10'), d('2026-12-11'), d('2026-12-16'), d('2026-12-17'), d('2026-12-30')])
    const ranges = rangesOf(off, weekdays)
    expect(ranges).toEqual([range('2026-12-10', '2026-12-11'), range('2026-12-16', '2026-12-17'), range('2026-12-30')])
    expect(offDaysIn(ranges, sprint)).toEqual(off)
  })

  it('counts only working days from a range over a weekend', () => {
    expect(offDaysIn([range('2026-12-11', '2026-12-14')], sprint)).toEqual(new Set([d('2026-12-11'), d('2026-12-14')]))
  })

  it('keeps the part of a range outside the sprint', () => {
    const original = [range('2026-12-07', '2026-12-11'), range('2026-12-29', '2027-01-05')]
    const merged = mergeDaysOff(original, d('2026-12-10'), d('2026-12-30'), new Set([d('2026-12-10')]), weekdays)
    expect(merged).toEqual([range('2026-12-07', '2026-12-10'), range('2026-12-31', '2027-01-05')])
  })

  it('clears the sprint’s days and nothing else', () => {
    const merged = mergeDaysOff([range('2026-12-14', '2026-12-18'), range('2027-02-01')], d('2026-12-10'), d('2026-12-30'), new Set(), weekdays)
    expect(merged).toEqual([range('2027-02-01')])
  })
})

describe('painting', () => {
  const before = new Set([d('2026-12-16')])

  it('marks the days between two tiles off, either way round', () => {
    expect(paintRange(before, sprint, 4, 2, true)).toEqual(new Set([d('2026-12-14'), d('2026-12-15'), d('2026-12-16')]))
  })

  it('marks them working again', () => {
    expect(paintRange(before, sprint, 2, 5, false)).toEqual(new Set())
  })

  it('leaves locked days as they were', () => {
    const locked = new Set([d('2026-12-15')])
    expect(paintRange(new Set(), sprint, 2, 3, true, locked)).toEqual(new Set([d('2026-12-14')]))
  })
})

describe('hours', () => {
  it('adds up activities, and has none without a record', () => {
    expect(hoursPerDay([{ name: 'Development', capacityPerDay: 4 }, { name: 'Testing', capacityPerDay: 2 }])).toBe(6)
    expect(hoursPerDay([])).toBeUndefined()
  })

  it('edits only a single activity and keeps its name', () => {
    expect(hoursEditable([{ name: 'Development', capacityPerDay: 6 }])).toBe(true)
    expect(hoursEditable([{ name: 'a', capacityPerDay: 1 }, { name: 'b', capacityPerDay: 1 }])).toBe(false)
    expect(withHoursPerDay([{ name: 'Development', capacityPerDay: 6 }], 4)).toEqual([{ name: 'Development', capacityPerDay: 4 }])
    expect(withHoursPerDay([], 8)).toEqual([{ name: '', capacityPerDay: 8 }])
  })

  it('sends the default for someone without an activity, since Azure DevOps refuses none', () => {
    expect(activitiesToSave(member('a', 'A', { activities: [] }))).toEqual([{ name: '', capacityPerDay: 8 }])
  })

  it('leaves team days off out of a person’s days off and hours', () => {
    const teamOff = new Set([d('2026-12-25')])
    const me = member('me', 'Boissevain, David', { daysOff: [range('2026-12-10', '2026-12-11'), range('2026-12-23', '2026-12-25')] })
    expect(memberStats(me, sprint, teamOff)).toEqual({ daysOff: 4, working: 10, hours: 80 })
  })

  it('totals the team, and has no total while nobody has hours', () => {
    const data = { members: [member('a', 'A'), member('b', 'B', { activities: [{ name: '', capacityPerDay: 6 }] })], teamDaysOff: [range('2026-12-25')], workingDays: weekdays }
    expect(teamHours(data, sprint)).toBe(14 * 8 + 14 * 6)
    expect(teamHours({ ...data, members: [member('a', 'A', { activities: [] })] }, sprint)).toBeUndefined()
  })
})

describe('people', () => {
  it('removes only that person, whatever the id’s case', () => {
    const data = { members: [member('A', 'Jansen, Anna'), member('b', 'de Vries, Bram')], teamDaysOff: [], workingDays: weekdays }
    expect(withoutMember(data, 'a').members.map(({ person }) => person.id)).toEqual(['b'])
    expect(withoutMember(data, 'x').members).toHaveLength(2)
  })

  it('puts you first, then the rest by first name', () => {
    const members = [member('1', 'Visser, Sem'), member('2', 'Jansen, Anna'), member('ME', 'Boissevain, David')]
    expect(inOrder(members, 'me').map(({ person }) => person.id)).toEqual(['ME', '2', '1'])
  })

  it('offers people assigned on the backlog who aren’t in the grid yet', () => {
    const node = (id: number, assignee: unknown, children: BacklogNode[] = []): BacklogNode =>
      ({ id, title: `${id}`, type: 'Feature', state: 'New', fields: { 'System.AssignedTo': assignee }, children }) as unknown as BacklogNode
    const tree = [
      node(1, person('a', 'Jansen, Anna'), [node(2, person('z', 'Zwart, Zoë')), node(3, { displayName: 'No id', uniqueName: 'x' })]),
      node(4, person('b', 'Bakker, Lotte')),
      node(5, person('Z', 'Zwart, Zoë')),
    ]
    expect(addablePeople(tree, [member('A', 'Jansen, Anna')]).map(({ id }) => id)).toEqual(['b', 'z'])
  })

  it('offers the team’s direct members too, once each, by first name', () => {
    const node = (id: number, assignee: unknown): BacklogNode =>
      ({ id, title: `${id}`, type: 'Feature', state: 'New', fields: { 'System.AssignedTo': assignee }, children: [] }) as unknown as BacklogNode
    const tree = [node(1, person('B', 'Bakker, Lotte')), node(2, person('z', 'Zwart, Zoë'))]
    const team = [person('b', 'Bakker, Lotte'), person('v', 'Visser, Sem'), person('A', 'Jansen, Anna')]
    expect(addablePeople(tree, [member('a', 'Jansen, Anna')], team).map(({ id }) => id)).toEqual(['b', 'v', 'z'])
  })
})
