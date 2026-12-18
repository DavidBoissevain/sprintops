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

// "4 weeks" when the length is near whole weeks (a Monday-to-Friday sprint of 12
// days is "2 weeks"), otherwise "10 days".
export function lengthLabel(start: Day, end: Day) {
  const days = end - start + 1
  const weeks = Math.round(days / 7)
  if (weeks >= 1 && Math.abs(days - weeks * 7) <= 2) return weeks === 1 ? '1 week' : `${weeks} weeks`
  return days === 1 ? '1 day' : `${days} days`
}

export interface NewSprintsForm {
  count: number
  weeks: number
  first: Day
  // The first sprint's name; the ones after it count up from it.
  name: string
}

export const maxNewSprints = 12

const weeksOf = (row: SprintRow) => Math.max(1, Math.round((row.end! - row.start! + 1) / 7))

// Continues from the project's last dated sprint: the day after it ends and the next
// name. The length is the one most of the last six sprints have, so a short sprint
// at the end (an IP week) doesn't set it; its name then counts on without its ending:
// "27_05_IP" gives "27_06".
export function newSprintsDefaults(rows: SprintRow[], today: Day): NewSprintsForm {
  const dated = rows.filter((row) => row.start !== undefined && row.end !== undefined)
  const last = dated.at(-1)
  if (!last) return { count: 3, weeks: 2, first: today, name: 'Sprint 1' }
  const counts = new Map<number, number>()
  for (const row of dated.slice(-6)) counts.set(weeksOf(row), (counts.get(weeksOf(row)) ?? 0) + 1)
  // The most common length; between equals, the later one, since Map keeps insertion order.
  const weeks = [...counts].reduce((best, entry) => (entry[1] >= best[1] ? entry : best))[0]
  const next = nextSprintName(last.name, 1)
  const name = weeksOf(last) === weeks ? next : next.replace(/^(.*\d)\D+$/, '$1')
  return { count: 3, weeks, first: last.end! + 1, name }
}

export type PlannedStatus = 'new' | 'exists'

export interface PlannedSprint extends SprintDraft {
  status: PlannedStatus
}

// The sprints the dialog will make, back to back. A name that already exists in the
// project (regardless of case) is left alone.
export function plannedSprints(form: NewSprintsForm, existing: string[]): PlannedSprint[] {
  const count = Math.min(maxNewSprints, Math.max(1, Math.floor(form.count) || 1))
  const length = Math.max(1, Math.floor(form.weeks) || 1) * 7
  const name = form.name.trim()
  const taken = new Set(existing.map((other) => other.toLocaleLowerCase()))
  return Array.from({ length: count }, (_, index) => {
    const sprintName = index === 0 ? name : nextSprintName(name, index)
    const start = form.first + index * length
    return { name: sprintName, start, end: start + length - 1, status: taken.has(sprintName.toLocaleLowerCase()) ? 'exists' : 'new' }
  })
}

// The project's other sprints a deleted sprint's items can move to, and the one
// picked at first: the next sprint, or else the last one before it. "No sprint" is
// always offered too.
export function deleteTargets(rows: SprintRow[], deleting: SprintRow) {
  const targets = rows.filter((row) => row.id !== deleting.id)
  const next = deleting.start === undefined ? undefined : targets.find((row) => row.start !== undefined && row.start > deleting.start!)
  return { targets, initial: next ?? targets.filter((row) => row.start !== undefined).at(-1) }
}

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
// gets the clicked sprint's new value. Sprints that have it already are left out.
export function tickChanges(rows: SprintRow[], team: string, clicked: string, anchor?: { id: string; team: string }): TeamChange[] {
  const here = rows.findIndex((row) => row.id === clicked)
  if (here < 0) return []
  const on = !rows[here].teams.includes(team)
  const there = anchor?.team === team ? rows.findIndex((row) => row.id === anchor.id) : -1
  const span = there < 0 ? [rows[here]] : rows.slice(Math.min(here, there), Math.max(here, there) + 1)
  return span.filter((row) => row.teams.includes(team) !== on).map((row) => ({ id: row.id, name: row.name, team, on }))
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
