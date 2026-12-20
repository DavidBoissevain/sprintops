import type { CapacityActivity, DateRange, Identity, Iteration, TeamMemberCapacity } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import { dayOf, isoOf, type Day } from '../../../lib/sprint-dates.ts'
import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import { assigneeField } from '../../backlog/edit/item-edits.ts'

// Hours per day a person gets when the page opens on a sprint where they have none (D82).
export const defaultHours = 8

// One person's capacity in the sprint shown.
export interface MemberCapacity {
  person: Identity
  // As Azure DevOps has them; empty while the person has no record in this sprint.
  activities: CapacityActivity[]
  // As stored, which may reach outside the sprint.
  daysOff: DateRange[]
  // Whether Azure DevOps has a record for them in this sprint. A new sprint has none
  // (`spike/capacity-probe.mjs`, 2026-12-20).
  saved: boolean
}

export interface CapacityData {
  members: MemberCapacity[]
  teamDaysOff: DateRange[]
  // Days of the week as `getUTCDay` numbers, Sunday 0.
  workingDays: number[]
}

const weekdayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const mondayToFriday = [1, 2, 3, 4, 5]

export function weekdayNumbers(names: string[] | undefined) {
  const numbers = (names ?? []).map((name) => weekdayNames.indexOf(name.toLowerCase())).filter((day) => day >= 0)
  return numbers.length ? numbers : mondayToFriday
}

// Day 0, 1 January 1970, was a Thursday.
export const weekdayOf = (day: Day) => (((day + 4) % 7) + 7) % 7

// The sprint's first and last day, or nothing for a sprint without dates.
export function sprintRange(sprint: Iteration) {
  const { startDate, finishDate } = sprint.attributes
  if (!startDate || !finishDate) return undefined
  const start = dayOf(startDate)
  const end = dayOf(finishDate)
  return end < start ? undefined : { start, end }
}

// The sprint's working days, first to last.
export function sprintDays(start: Day, end: Day, workingDays: number[]) {
  const days: Day[] = []
  for (let day = start; day <= end; day++) if (workingDays.includes(weekdayOf(day))) days.push(day)
  return days
}

// Every calendar day the ranges cover.
export function daysOfRanges(ranges: DateRange[]) {
  const days = new Set<Day>()
  for (const { start, end } of ranges) for (let day = dayOf(start); day <= dayOf(end); day++) days.add(day)
  return days
}

// Days as ranges. Days with only non-working days between them share a range, so a
// Friday and the Monday after are one, as Azure DevOps' own dialog makes them.
export function rangesOf(days: Iterable<Day>, workingDays: number[]): DateRange[] {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  const ranges: { start: Day; end: Day }[] = []
  for (const day of sorted) {
    const last = ranges.at(-1)
    let joins = last !== undefined
    for (let between = (last?.end ?? day) + 1; joins && between < day; between++) {
      if (workingDays.includes(weekdayOf(between))) joins = false
    }
    if (last && joins) last.end = day
    else ranges.push({ start: day, end: day })
  }
  return ranges.map(({ start, end }) => ({ start: isoOf(start), end: isoOf(end) }))
}

// The sprint's working days the ranges cover.
export function offDaysIn(ranges: DateRange[], days: Day[]) {
  const covered = daysOfRanges(ranges)
  return new Set(days.filter((day) => covered.has(day)))
}

// The ranges to store once the sprint's days off are `off`: what lay outside the sprint
// (from `start` to `end`) stays as it was.
export function mergeDaysOff(original: DateRange[], start: Day, end: Day, off: Set<Day>, workingDays: number[]) {
  const outside = [...daysOfRanges(original)].filter((day) => day < start || day > end)
  return rangesOf([...outside, ...off], workingDays)
}

// The days between two tiles of a row set to `off`, from the row as it was. Locked
// days, the team's days off in a person's row, keep their value.
export function paintRange(before: Set<Day>, days: Day[], from: number, to: number, off: boolean, locked: Set<Day> = new Set()) {
  const next = new Set(before)
  for (let index = Math.min(from, to); index <= Math.max(from, to); index++) {
    const day = days[index]
    if (day === undefined || locked.has(day)) continue
    if (off) next.add(day)
    else next.delete(day)
  }
  return next
}

export const sameDays = (a: Set<Day>, b: Set<Day>) => a.size === b.size && [...a].every((day) => b.has(day))

// The person's hours per day over all their activities, or nothing while they have none.
export const hoursPerDay = (activities: CapacityActivity[]) =>
  activities.length ? activities.reduce((sum, activity) => sum + activity.capacityPerDay, 0) : undefined

// Hours can be typed only for a single activity; several are split in Azure DevOps.
export const hoursEditable = (activities: CapacityActivity[]) => activities.length <= 1

// Sets the hours and keeps the activity's name, which the page doesn't show (D82).
export const withHoursPerDay = (activities: CapacityActivity[], hours: number): CapacityActivity[] =>
  activities.length ? [{ ...activities[0], capacityPerDay: hours }] : [{ name: '', capacityPerDay: hours }]

// What a write sends for someone without a record yet: Azure DevOps refuses no activity.
export const activitiesToSave = (member: MemberCapacity) =>
  member.activities.length ? member.activities : withHoursPerDay([], defaultHours)

export function memberStats(member: MemberCapacity, days: Day[], teamOff: Set<Day>) {
  const off = offDaysIn(member.daysOff, days)
  let daysOff = 0
  let working = 0
  for (const day of days) {
    if (teamOff.has(day)) continue
    if (off.has(day)) daysOff++
    else working++
  }
  const perDay = hoursPerDay(member.activities)
  return { daysOff, working, hours: perDay === undefined ? undefined : working * perDay }
}

export function teamHours(data: CapacityData, days: Day[]) {
  const teamOff = offDaysIn(data.teamDaysOff, days)
  const hours = data.members.map((member) => memberStats(member, days, teamOff).hours)
  return hours.some((value) => value !== undefined) ? hours.reduce<number>((sum, value) => sum + (value ?? 0), 0) : undefined
}

const keyOf = (person: Identity) => person.id.toLowerCase()

// The people the grid shows: those with a record in this sprint, then, without one, the
// team's direct members and everyone who had a record in the previous sprint, so the
// team carries over from sprint to sprint (D82).
export function carriedOver(current: TeamMemberCapacity[], previous: TeamMemberCapacity[], direct: Identity[]): MemberCapacity[] {
  const members = new Map<string, MemberCapacity>()
  for (const { teamMember, activities, daysOff } of current) {
    members.set(keyOf(teamMember), { person: teamMember, activities, daysOff, saved: true })
  }
  for (const person of [...direct, ...previous.map(({ teamMember }) => teamMember)]) {
    if (!members.has(keyOf(person))) members.set(keyOf(person), { person, activities: [], daysOff: [], saved: false })
  }
  return [...members.values()]
}

// You first, then the rest by first name, as names are shown.
export function inOrder(members: MemberCapacity[], meId?: string) {
  const name = (member: MemberCapacity) => firstNameFirst(member.person.displayName)
  const isMe = (member: MemberCapacity) => meId !== undefined && member.person.id.toLowerCase() === meId.toLowerCase()
  return [...members].sort((a, b) => Number(isMe(b)) - Number(isMe(a)) || name(a).localeCompare(name(b), undefined, { sensitivity: 'base' }))
}

const isIdentity = (value: unknown): value is Identity =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Identity).id === 'string' &&
  typeof (value as Identity).displayName === 'string' &&
  typeof (value as Identity).uniqueName === 'string'

// Who "Add person" offers: the people assigned on the team's backlog who aren't in the
// grid yet, by first name.
export function addablePeople(tree: BacklogNode[], members: MemberCapacity[]) {
  const taken = new Set(members.map(({ person }) => keyOf(person)))
  const people = new Map<string, Identity>()
  const visit = (nodes: BacklogNode[]) => {
    for (const node of nodes) {
      const person = node.fields[assigneeField]
      if (isIdentity(person) && !taken.has(keyOf(person)) && !people.has(keyOf(person))) {
        const { id, displayName, uniqueName, imageUrl } = person
        people.set(keyOf(person), { id, displayName, uniqueName, ...(typeof imageUrl === 'string' && { imageUrl }) })
      }
      visit(node.children)
    }
  }
  visit(tree)
  return [...people.values()].sort((a, b) =>
    firstNameFirst(a.displayName).localeCompare(firstNameFirst(b.displayName), undefined, { sensitivity: 'base' }),
  )
}
