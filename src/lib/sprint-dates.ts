import type { Iteration } from './azure-devops.ts'

const dayMs = 24 * 60 * 60 * 1000

// A date as a whole number of days since 1 January 1970, UTC.
export type Day = number

// Rounded to the nearest midnight UTC. Sprint dates and the dates the app writes
// are midnight UTC, but a date written as "00:00+01:00" is kept as 23:00 UTC the
// day before (checked 2026-12-14), which this puts back on its own day.
export const dayOf = (iso: string): Day => Math.round(Date.parse(iso) / dayMs)

// The form the app writes, which Azure DevOps keeps as sent.
export const isoOf = (day: Day) => `${keyOf(day)}T00:00:00Z`

// "2027-01-04"
export const keyOf = (day: Day) => new Date(day * dayMs).toISOString().slice(0, 10)

// Today's date where the user is.
export const todayOf = (now = new Date()): Day => Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / dayMs)

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const formatDay = (day: Day) => dayFormat.format(new Date(day * dayMs))

const dayYearFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

// "7 Dec – 18 Dec 2026", or "21 Dec 2026 – 1 Jan 2027" across a new year.
export function formatRange(start: Day, end: Day) {
  const sameYear = new Date(start * dayMs).getUTCFullYear() === new Date(end * dayMs).getUTCFullYear()
  return `${sameYear ? formatDay(start) : dayYearFormat.format(new Date(start * dayMs))} – ${dayYearFormat.format(new Date(end * dayMs))}`
}

// The calendar picks local dates; a Day is a UTC midnight. These keep the same date across both.
export const localDateOf = (day: Day) => {
  const utc = new Date(day * dayMs)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}
export const dayOfLocal = (date: Date): Day => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs

export interface Sprint {
  // The start date, such as "2027-01-04". The plan keeps percentages by it, so a
  // sprint that is created later keeps the shares planned for it.
  key: string
  name: string
  start: Day
  // The last day, included.
  end: Day
  // Missing for an upcoming sprint that doesn't exist in Azure DevOps yet.
  iteration?: Iteration
}

export function datedSprints(iterations: Iteration[]): Sprint[] {
  return iterations
    .flatMap((iteration) => {
      const { startDate, finishDate } = iteration.attributes
      if (!startDate || !finishDate) return []
      const start = dayOf(startDate)
      const end = dayOf(finishDate)
      return end < start ? [] : [{ key: keyOf(start), name: iteration.name, start, end, iteration }]
    })
    .sort((a, b) => a.start - b.start)
}

// "Sprint 18" gives "Sprint 19", and "26_09" gives "26_10". The last number counts up,
// keeping its zero padding. A name without a number gets the step added.
export function nextSprintName(name: string, step: number) {
  const match = /^(.*?)(\d+)(\D*)$/.exec(name)
  if (!match) return `${name} +${step}`
  const [, before, digits, after] = match
  return `${before}${String(Number(digits) + step).padStart(digits.length, '0')}${after}`
}
