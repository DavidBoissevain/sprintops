import { describe, expect, it } from 'vitest'
import type { Identity } from '../../../../lib/azure-devops.ts'
import { dayOf } from '../../../../lib/sprint-dates.ts'
import type { CapacityData, MemberCapacity } from '../../../../pages/taskboard/capacity/capacity-logic.ts'
import {
  burndownPoints,
  burndownSummary,
  capacityLeft,
  chartDays,
  dayOfDateSK,
  fitOf,
  liveRemaining,
  openStates,
} from '../../../../pages/taskboard/burndown/burndown-logic.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const range = (start: string, end = start) => ({ start: `${start}T00:00:00Z`, end: `${end}T00:00:00Z` })

const person = (id: string): Identity => ({ id, displayName: id, uniqueName: `${id}@example.com` })
const member = (id: string, hours: number, daysOff = [] as ReturnType<typeof range>[]): MemberCapacity => ({
  person: person(id),
  activities: [{ name: '', capacityPerDay: hours }],
  daysOff,
})

// A sprint from Monday 14 to Friday 25 December 2026, with Christmas off for the team.
const capacity: CapacityData = {
  members: [member('a', 6, [range('2026-12-22', '2026-12-23')]), member('b', 4)],
  teamDaysOff: [range('2026-12-25')],
  workingDays: [1, 2, 3, 4, 5],
}
const start = d('2026-12-14')
const end = d('2026-12-25')

describe('chartDays', () => {
  it('has the working days without weekends and team days off', () => {
    const days = chartDays(start, end, capacity)
    expect(days).toHaveLength(9)
    expect(days).not.toContain(d('2026-12-19'))
    expect(days).not.toContain(d('2026-12-25'))
    expect(days.at(-1)).toBe(d('2026-12-24'))
  })
})

describe('capacityLeft', () => {
  const days = chartDays(start, end, capacity)

  it('counts the hours after each day, so the last day has none', () => {
    const left = capacityLeft(days, capacity)
    expect(left.at(-1)).toBe(0)
    // After Wednesday 23: only Thursday 24, when both work.
    expect(left[days.indexOf(d('2026-12-23'))]).toBe(10)
    // After Monday 21: a is off on 22 and 23, so 4 + 4 + 10.
    expect(left[days.indexOf(d('2026-12-21'))]).toBe(18)
    // After Monday 14: four more days of 10, then the 18 after Monday 21 and Monday 21 itself.
    expect(left[0]).toBe(4 * 10 + 10 + 18)
  })

  it('counts nothing for someone without hours', () => {
    const left = capacityLeft(days, { ...capacity, members: [{ ...member('c', 0), activities: [] }] })
    expect(left.every((hours) => hours === 0)).toBe(true)
  })
})

describe('liveRemaining', () => {
  const open = new Map([
    ['Task', openStates([
      { name: 'To Do', color: '', category: 'Proposed' },
      { name: 'In Progress', color: '', category: 'InProgress' },
      { name: 'Done', color: '', category: 'Completed' },
      { name: 'Removed', color: '', category: 'Removed' },
    ])],
  ])

  it('adds up the remaining work on open tasks only', () => {
    const tasks = [
      { type: 'Task', state: 'To Do', remaining: 5 },
      { type: 'Task', state: 'In Progress', remaining: 3 },
      { type: 'Task', state: 'In Progress' },
      { type: 'Task', state: 'Done', remaining: 8 },
      { type: 'Task', state: 'Removed', remaining: 2 },
      { type: 'Bug', state: 'Active', remaining: 4 },
    ]
    expect(liveRemaining(tasks, open)).toBe(8)
  })
})

describe('dayOfDateSK', () => {
  it('reads the day Analytics gives as a number', () => {
    expect(dayOfDateSK(20261218)).toBe(d('2026-12-18'))
    expect(dayOfDateSK(20270101)).toBe(d('2027-01-01'))
  })
})

describe('burndownPoints', () => {
  const days = chartDays(start, end, capacity)
  const left = capacityLeft(days, capacity)
  const snapshots = [
    { day: d('2026-12-14'), remaining: 40 },
    { day: d('2026-12-15'), remaining: 35 },
    { day: d('2026-12-17'), remaining: 30 },
    { day: d('2026-12-18'), remaining: 99 },
  ]
  const points = (today: string, live = 20) => burndownPoints({ days, end, capacity: left, snapshots, live, today: d(today) })

  it('takes past days from Analytics and today live', () => {
    const shown = points('2026-12-18')
    expect(shown[0]).toEqual({ day: d('2026-12-14'), capacity: left[0], work: 40 })
    expect(shown[4]).toMatchObject({ day: d('2026-12-18'), work: 20, now: true })
  })

  it('has no work for the days still to come', () => {
    expect(points('2026-12-18').slice(5).every((point) => point.work === undefined)).toBe(true)
  })

  it('counts a past day without a row as nothing left', () => {
    expect(points('2026-12-18')[2]).toMatchObject({ day: d('2026-12-16'), work: 0 })
  })

  it('puts the live value on Friday at the weekend', () => {
    const shown = points('2026-12-20')
    expect(shown[4]).toMatchObject({ day: d('2026-12-18'), work: 20, now: true })
    expect(shown[5].work).toBeUndefined()
  })

  it('shows only Analytics once the sprint is over', () => {
    const shown = burndownPoints({ days, end, capacity: left, snapshots, live: 20, today: d('2027-01-04') })
    expect(shown.some((point) => point.now)).toBe(false)
    expect(shown[4].work).toBe(99)
    expect(shown.at(-1)?.work).toBe(0)
  })

  it('gives a sprint that has not started one point, on its first day', () => {
    const shown = burndownPoints({ days, end, capacity: left, snapshots: [], live: 54, today: d('2026-12-10') })
    expect(shown.filter((point) => point.work !== undefined)).toEqual([{ day: d('2026-12-14'), capacity: left[0], work: 54, now: true }])
  })
})

describe('burndownSummary', () => {
  const days = chartDays(start, end, capacity)
  const left = capacityLeft(days, capacity)
  const snapshots = [
    { day: d('2026-12-14'), remaining: 40 },
    { day: d('2026-12-15'), remaining: 35 },
    { day: d('2026-12-17'), remaining: 30 },
    { day: d('2026-12-18'), remaining: 99 },
  ]
  const summary = (today: string, live = 20) => burndownSummary(burndownPoints({ days, end, capacity: left, snapshots, live, today: d(today) }))

  it('describes the live point during the sprint', () => {
    const shown = summary('2026-12-18')
    expect(shown).toMatchObject({ work: 20, capacity: left[4], gap: left[4] - 20, daysAfter: 4, finished: false })
    expect(shown?.point.day).toBe(d('2026-12-18'))
    expect(shown?.previous).toEqual({ day: d('2026-12-17'), work: 30 })
  })

  it('describes the last day once the sprint is over', () => {
    const shown = summary('2027-01-04')
    expect(shown).toMatchObject({ work: 0, capacity: 0, daysAfter: 0, finished: true })
    expect(shown?.point.day).toBe(d('2026-12-24'))
  })

  it('has no day before for a sprint that has not started', () => {
    const shown = summary('2026-12-10', 54)
    expect(shown).toMatchObject({ work: 54, daysAfter: days.length - 1, finished: false })
    expect(shown?.previous).toBeUndefined()
  })

  it('has nothing without work', () => {
    expect(burndownSummary([{ day: d('2026-12-14'), capacity: 10 }])).toBeUndefined()
  })
})

describe('fitOf', () => {
  it('says how much is spare or short during the sprint', () => {
    expect(fitOf({ gap: 3, work: 61, finished: false })).toEqual({ ok: true, text: '3 h spare' })
    expect(fitOf({ gap: -12.4, work: 40, finished: false })).toEqual({ ok: false, text: '12 h short' })
  })

  it('never says a fraction of an hour is short', () => {
    expect(fitOf({ gap: -0.3, work: 10, finished: false })).toEqual({ ok: true, text: '0 h spare' })
  })

  it('says whether a finished sprint got everything done', () => {
    expect(fitOf({ gap: 0, work: 0, finished: true })).toEqual({ ok: true, text: 'Finished' })
    expect(fitOf({ gap: -12, work: 12, finished: true })).toEqual({ ok: false, text: '12 h not done' })
  })
})
