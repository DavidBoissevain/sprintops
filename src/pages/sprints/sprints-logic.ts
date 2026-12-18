import type { IterationNode } from '../../lib/azure-devops.ts'
import { dayOf, nextSprintName, type Day } from '../../lib/sprint-dates.ts'
import type { SprintDraft } from '../../lib/sprint-nodes.ts'

// A sprint of the project, with the teams that use it (D77).
export interface SprintRow {
  // The node's identifier, which is also a team iteration's id.
  id: string
  name: string
  start?: Day
  end?: Day
  // Under the project's iteration root, as the node API wants it: "Sprint 10".
  path: string
  // With the project in front, as work items carry it: "Fabrikam\Sprint 10".
  iterationPath: string
  // The teams of the project that use it, by name.
  teams: string[]
}

const datesOf = (startDate?: string, finishDate?: string) => {
  const start = startDate ? dayOf(startDate) : undefined
  const end = finishDate ? dayOf(finishDate) : undefined
  return start !== undefined && end !== undefined && end >= start ? { start, end } : {}
}

// Dated sprints by start date, then any without dates.
const byStart = (a: SprintRow, b: SprintRow) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.name.localeCompare(b.name)

// Every sprint in the project's iteration tree: the nodes without children, at any
// depth. Folders are left out; a sprint in one keeps its folder in `path`.
export function projectRows(root: IterationNode, project: string, usedBy: Record<string, string[]>): SprintRow[] {
  const rows: SprintRow[] = []
  const walk = (node: IterationNode, parentPath: string) => {
    for (const child of node.children ?? []) {
      const path = parentPath ? `${parentPath}\\${child.name}` : child.name
      if (child.hasChildren || child.children?.length) walk(child, path)
      else
        rows.push({
          id: child.identifier,
          name: child.name,
          ...datesOf(child.attributes?.startDate, child.attributes?.finishDate),
          path,
          iterationPath: `${project}\\${path}`,
          teams: usedBy[child.identifier] ?? [],
        })
    }
  }
  walk(root, '')
  return rows.sort(byStart)
}

// "2027\Q1" for a sprint at "2027\Q1\Sprint 3", and "" for one under the root.
export const folderOf = (path: string) => path.split('\\').slice(0, -1).join('\\')

const sprintsBeforeToday = 2

// How many sprints fold away: all but two before the first one that hasn't ended,
// as on the plan. Sprints without dates come last and never fold.
export function foldCount(rows: SprintRow[], today: Day) {
  const dated = rows.filter((row) => row.end !== undefined)
  const open = dated.findIndex((row) => row.end! >= today)
  return Math.max(0, (open < 0 ? dated.length : open) - sprintsBeforeToday)
}

export const isCurrent = (row: SprintRow, today: Day) => row.start !== undefined && row.end !== undefined && row.start <= today && today <= row.end

// A sprint that has ended. It can't be deleted, and no team can stop using it.
export const isPast = (row: SprintRow, today: Day) => row.end !== undefined && row.end < today

const plural = (count: number, unit: string) => (count === 1 ? `1 ${unit}` : `${count} ${unit}s`)

// The exact length: "4 weeks" only for whole weeks, else "2 weeks + 1 day", or
// "4 days" under a week. A sprint ending on a Friday counts the weekend after it,
// so Monday to Friday a week later is "2 weeks".
export function lengthLabel(start: Day, end: Day) {
  const days = end - start + 1
  // Day 0, 1 January 1970, was a Thursday; 5 is Friday, as in getUTCDay.
  const endsFriday = (end + 4) % 7 === 5
  const counted = endsFriday && (days + 2) % 7 === 0 ? days + 2 : days
  const weeks = Math.floor(counted / 7)
  const rest = counted % 7
  if (weeks === 0) return plural(days, 'day')
  return rest === 0 ? plural(weeks, 'week') : `${plural(weeks, 'week')} + ${plural(rest, 'day')}`
}

// A short sprint (an IP sprint, for example) after every few sprints, over and over
// (D78). The new sprints then come in rounds: `every` sprints and a short one, so a
// batch always ends on a short sprint.
export interface IpRhythm {
  // The sprints before each short sprint.
  every: number
  // The short sprint's length.
  weeks: number
  // Put after its number: "_IP" makes "27_10_IP".
  ending: string
  // The sprints the first round still has before its short sprint, read from the
  // project's last sprints: `every` after a short sprint, fewer partway through a round.
  first: number
}

export interface NewSprintsForm {
  // The sprints to make, without short sprints.
  count: number
  // The rounds to make, with short sprints. The first one finishes a round the
  // project is partway through.
  rounds: number
  weeks: number
  first: Day
  // The first sprint's name; the ones after it count up from it.
  name: string
  // Whether short sprints are added, by `rhythm`.
  ip: boolean
  rhythm: IpRhythm
}

export const maxNewSprints = 40

// `every` from 1, and `first` from 0 up to `every`.
function roundShape(rhythm: IpRhythm) {
  const every = whole(rhythm.every, 1)
  return { every, first: Math.min(every, Math.max(0, Math.floor(rhythm.first) || 0)) }
}

// The most rounds that stay within 40 sprints.
export function maxRounds(form: NewSprintsForm) {
  const { every, first } = roundShape(form.rhythm)
  return Math.max(1, 1 + Math.floor((maxNewSprints - first - 1) / (every + 1)))
}

// The weeks a whole round takes: its sprints and the short one.
export const roundWeeks = (form: NewSprintsForm) => whole(form.rhythm.every, 1) * whole(form.weeks, 1) + whole(form.rhythm.weeks, 1)

const weeksOf = (row: SprintRow) => Math.max(1, Math.round((row.end! - row.start! + 1) / 7))

const defaultRhythm: IpRhythm = { every: 4, weeks: 1, ending: '_IP', first: 4 }

// The IP rhythm the project's last sprints show: sprints shorter than the usual length
// are IP sprints. The last one gives the ending and length, the gap between the last
// two how many sprints come between, and the sprints after the last one where the
// next falls. Without one, 4 sprints and then 1 week named "_IP".
function rhythmOf(dated: SprintRow[], weeks: number): IpRhythm {
  const ips = dated.flatMap((row, index) => (weeksOf(row) < weeks ? [index] : []))
  const last = ips.at(-1)
  if (last === undefined) return defaultRhythm
  const before = ips.at(-2)
  const every = before === undefined ? defaultRhythm.every : Math.max(1, last - before - 1)
  const ending = /^(.*?)(\d+)(\D*)$/.exec(dated[last].name)?.[3] || defaultRhythm.ending
  return { every, weeks: weeksOf(dated[last]), ending, first: Math.max(0, every - (dated.length - 1 - last)) }
}

// Continues from the project's last dated sprint: the day after it ends and the next
// name. The length is the one most of the last six sprints have, so a short sprint
// at the end (an IP week) doesn't set it; its name then counts on without its ending:
// "27_05_IP" gives "27_06". IP sprints start off, with the rhythm read from history.
export function newSprintsDefaults(rows: SprintRow[], today: Day): NewSprintsForm {
  const dated = rows.filter((row) => row.start !== undefined && row.end !== undefined)
  const last = dated.at(-1)
  if (!last) return { count: 3, rounds: 1, weeks: 2, first: today, name: 'Sprint 1', ip: false, rhythm: defaultRhythm }
  const counts = new Map<number, number>()
  for (const row of dated.slice(-6)) counts.set(weeksOf(row), (counts.get(weeksOf(row)) ?? 0) + 1)
  // The most common length; between equals, the later one, since Map keeps insertion order.
  const weeks = [...counts].reduce((best, entry) => (entry[1] >= best[1] ? entry : best))[0]
  const next = nextSprintName(last.name, 1)
  const name = weeksOf(last) === weeks ? next : next.replace(/^(.*\d)\D+$/, '$1')
  return { count: 3, rounds: 1, weeks, first: last.end! + 1, name, ip: false, rhythm: rhythmOf(dated, weeks) }
}

export type PlannedStatus = 'new' | 'exists'

export interface PlannedSprint extends SprintDraft {
  status: PlannedStatus
  ip: boolean
}

const whole = (value: number, min: number) => Math.max(min, Math.floor(value) || min)
const yearOf = (day: Day) => new Date(day * 24 * 60 * 60 * 1000).getUTCFullYear()

// The name after `name`, for a sprint starting on `start` when the one before started
// on `previousStart`. A name that begins with its start year ("27_25") starts again at
// 01 when a sprint starts in a new year ("28_01"), as 26_19IP was followed by 27_01.
function followingName(name: string, previousStart: Day, start: Day) {
  const match = /^(\d{2})(\D+)(\d+)$/.exec(name)
  const year = yearOf(start)
  if (match && Number(match[1]) === yearOf(previousStart) % 100 && year > yearOf(previousStart))
    return `${String(year % 100).padStart(2, '0')}${match[2]}${'1'.padStart(match[3].length, '0')}`
  return nextSprintName(name, 1)
}

// How many sprints the form makes: `count`, or with short sprints whole rounds.
function sprintCount(form: NewSprintsForm) {
  if (!form.ip) return Math.min(maxNewSprints, whole(form.count, 1))
  const { every, first } = roundShape(form.rhythm)
  const rounds = Math.min(maxRounds(form), whole(form.rounds, 1))
  return first + 1 + (rounds - 1) * (every + 1)
}

// The sprints the dialog will make, back to back. With short sprints on, one ends
// each round: it takes the next number with the ending after it. A name that already
// exists in the project (regardless of case) is left alone.
export function plannedSprints(form: NewSprintsForm, existing: string[]): PlannedSprint[] {
  const count = sprintCount(form)
  const weeks = whole(form.weeks, 1)
  const { every, first } = roundShape(form.rhythm)
  const offset = every - first
  const taken = new Set(existing.map((other) => other.toLocaleLowerCase()))
  const planned: PlannedSprint[] = []
  let name = form.name.trim()
  let start = form.first
  for (let index = 0; index < count; index++) {
    if (index > 0) name = followingName(name, planned[index - 1].start, start)
    const ip = form.ip && (offset + index) % (every + 1) === every
    const sprintName = ip ? `${name}${form.rhythm.ending.trim()}` : name
    const end = start + (ip ? whole(form.rhythm.weeks, 1) : weeks) * 7 - 1
    planned.push({ name: sprintName, start, end, ip, status: taken.has(sprintName.toLocaleLowerCase()) ? 'exists' : 'new' })
    start = end + 1
  }
  return planned
}

// What fits in 52 weeks from the first start: sprints, or with short sprints the
// rounds whose short sprint ends in time.
export function yearCount(form: NewSprintsForm) {
  const lastDay = form.first + 52 * 7 - 1
  const planned = plannedSprints({ ...form, count: maxNewSprints, rounds: maxRounds(form) }, [])
  const fitting = planned.filter((sprint) => sprint.end <= lastDay && (!form.ip || sprint.ip)).length
  return Math.max(1, fitting)
}

export interface PlannedRound {
  sprints: PlannedSprint[]
  // Whether it finishes a round the project is partway through.
  partial: boolean
}

// The planned sprints by round, each ending on its short sprint.
export function roundsOf(planned: PlannedSprint[], form: NewSprintsForm): PlannedRound[] {
  const { every, first } = roundShape(form.rhythm)
  const rounds: PlannedRound[] = []
  let sprints: PlannedSprint[] = []
  for (const sprint of planned) {
    sprints.push(sprint)
    if (!sprint.ip) continue
    rounds.push({ sprints, partial: rounds.length === 0 && first < every })
    sprints = []
  }
  if (sprints.length > 0) rounds.push({ sprints, partial: false })
  return rounds
}

// The project's other sprints deleted sprints' items can move to, and the one picked
// at first: the next sprint after the last one deleted, or else the last one before
// them. "No sprint" is always offered too.
export function deleteTargets(rows: SprintRow[], deleting: SprintRow[]) {
  const ids = new Set(deleting.map((row) => row.id))
  const targets = rows.filter((row) => !ids.has(row.id))
  const starts = deleting.flatMap((row) => (row.start === undefined ? [] : [row.start]))
  const latest = starts.length === deleting.length ? Math.max(...starts) : undefined
  const next = latest === undefined ? undefined : targets.find((row) => row.start !== undefined && row.start > latest)
  return { targets, initial: next ?? targets.filter((row) => row.start !== undefined).at(-1) }
}

// The sprints that can be deleted: past sprints can't.
export const deletable = (rows: SprintRow[], today: Day) => rows.filter((row) => !isPast(row, today))

// What's wrong with an edit, if anything.
export function editProblem(name: string, start: Day, end: Day) {
  if (!name.trim()) return 'Give the sprint a name.'
  if (end < start) return 'The end date has to be on or after the start date.'
  return undefined
}

// The project's teams with yours first, the rest by name.
export const teamOrder = (teams: string[], mine: string) =>
  [...teams].sort((a, b) => Number(b === mine) - Number(a === mine) || a.localeCompare(b))

export interface TeamChange {
  id: string
  name: string
  team: string
  // Whether the team uses it afterwards.
  on: boolean
}

// What a click on a team's tick does. It flips the clicked sprint; with Shift after
// an earlier click in the same team's column, every sprint from that one to this one
// gets the clicked sprint's new value. Sprints that have it already are left out, and
// past sprints are never unticked.
export function tickChanges(rows: SprintRow[], team: string, clicked: string, today: Day, anchor?: { id: string; team: string }): TeamChange[] {
  const here = rows.findIndex((row) => row.id === clicked)
  if (here < 0) return []
  const on = !rows[here].teams.includes(team)
  const there = anchor?.team === team ? rows.findIndex((row) => row.id === anchor.id) : -1
  const span = there < 0 ? [rows[here]] : rows.slice(Math.min(here, there), Math.max(here, there) + 1)
  return span
    .filter((row) => row.teams.includes(team) !== on && (on || !isPast(row, today)))
    .map((row) => ({ id: row.id, name: row.name, team, on }))
}

// The rows with team changes applied, for the grid to show them before they're sent.
export function withChanges(rows: SprintRow[], changes: TeamChange[]): SprintRow[] {
  if (changes.length === 0) return rows
  return rows.map((row) => {
    const mine = changes.filter((change) => change.id === row.id)
    if (mine.length === 0) return row
    let teams = row.teams
    for (const change of mine) teams = change.on ? [...new Set([...teams, change.team])] : teams.filter((team) => team !== change.team)
    return { ...row, teams: teams.sort((a, b) => a.localeCompare(b)) }
  })
}
