import type { WorkItemTypeState } from '../../../lib/azure-devops.ts'
import type { Day } from '../../../lib/sprint-dates.ts'
import { daysOfRanges, hoursPerDay, offDaysIn, sprintDays, type CapacityData } from '../capacity/capacity-logic.ts'
import type { BoardTask } from '../taskboard-logic.ts'

// One day of the burndown (D87).
export interface BurndownPoint {
  day: Day
  // Hours of work left on open tasks at the end of the day, or now for the live point.
  // None for days still to come.
  work?: number
  // Hours of capacity left once the day is over.
  capacity: number
  // Read from the tasks now, not from Analytics.
  now?: boolean
}

// A day as Analytics has it, such as 20261218.
export const dayOfDateSK = (dateSK: number): Day => {
  const text = String(dateSK)
  return Date.UTC(Number(text.slice(0, 4)), Number(text.slice(4, 6)) - 1, Number(text.slice(6, 8))) / 86_400_000
}

// The days the chart shows: the sprint's working days without the team's days off.
export function chartDays(start: Day, end: Day, capacity: CapacityData) {
  const days = sprintDays(start, end, capacity.workingDays)
  const teamOff = offDaysIn(capacity.teamDaysOff, days)
  return days.filter((day) => !teamOff.has(day))
}

// For each day, the team's hours on the days after it: what's left once that day is
// over, so the last day has none. A person counts their hours per day unless they're off.
export function capacityLeft(days: Day[], capacity: CapacityData) {
  const people = capacity.members.map((member) => ({ perDay: hoursPerDay(member.activities) ?? 0, off: daysOfRanges(member.daysOff) }))
  const left: number[] = []
  let after = 0
  for (let index = days.length - 1; index >= 0; index--) {
    left[index] = after
    after += people.reduce((sum, person) => (person.off.has(days[index]) ? sum : sum + person.perDay), 0)
  }
  return left
}

// A type's states that count as open: not Completed and not Removed, as in the Analytics query.
export const openStates = (states: WorkItemTypeState[]) =>
  new Set(states.filter(({ category }) => category !== 'Completed' && category !== 'Removed').map(({ name }) => name))

// The remaining work on the open tasks now. `open` holds each task type's open states.
export const liveRemaining = (tasks: Pick<BoardTask, 'type' | 'state' | 'remaining'>[], open: Map<string, Set<string>>) =>
  tasks.reduce((sum, task) => (open.get(task.type)?.has(task.state) ? sum + (task.remaining ?? 0) : sum), 0)

interface PointsInput {
  days: Day[]
  // The sprint's last day, which may come after its last working day.
  end: Day
  capacity: number[]
  // From Analytics: the work left at the end of each day that had an open task.
  snapshots: { day: Day; remaining: number }[]
  // The work left now, from the tasks.
  live: number
  today: Day
}

// The numbers above the chart (D89): where the sprint stands now, or where it ended.
export interface BurndownSummary {
  // The live point, or the last point of a finished sprint.
  point: BurndownPoint
  work: number
  capacity: number
  // Capacity left minus work left: below 0, there's more work than capacity.
  gap: number
  // The point before it, for "−5 h since Fri 18". None before the sprint starts.
  previous?: { day: Day; work: number }
  // The working days after the point.
  daysAfter: number
  finished: boolean
}

export function burndownSummary(points: BurndownPoint[]): BurndownSummary | undefined {
  const index = points.findLastIndex((point) => point.work !== undefined)
  if (index < 0) return undefined
  const point = points[index]
  const work = point.work ?? 0
  const before = index > 0 ? points[index - 1] : undefined
  return {
    point,
    work,
    capacity: point.capacity,
    gap: point.capacity - work,
    previous: before?.work === undefined ? undefined : { day: before.day, work: before.work },
    daysAfter: points.length - 1 - index,
    finished: !point.now,
  }
}

const hoursText = (value: number) => `${Math.round(value)} h`

// Whether the work fits, in words for the chip.
export function fitOf({ gap, work, finished }: Pick<BurndownSummary, 'gap' | 'work' | 'finished'>) {
  // Rounded first, so a fraction of an hour short never reads "0 h short".
  if (finished) return Math.round(work) > 0 ? { ok: false, text: `${hoursText(work)} not done` } : { ok: true, text: 'Finished' }
  return Math.round(gap) >= 0 ? { ok: true, text: `${hoursText(gap)} spare` } : { ok: false, text: `${hoursText(-gap)} short` }
}

// Past days come from Analytics; a past day without a row had no open task, so 0 is left.
// Until the sprint is over, the live value takes the last working day up to today, or
// the first day of a sprint that hasn't started. Later days have no work yet.
export function burndownPoints({ days, end, capacity, snapshots, live, today }: PointsInput): BurndownPoint[] {
  const saved = new Map(snapshots.map(({ day, remaining }) => [day, remaining]))
  const liveIndex = today > end ? -1 : Math.max(0, days.findLastIndex((day) => day <= today))
  return days.map((day, index) => {
    const point = { day, capacity: capacity[index] ?? 0 }
    if (index === liveIndex) return { ...point, work: live, now: true }
    if (day < today) return { ...point, work: saved.get(day) ?? 0 }
    return point
  })
}
