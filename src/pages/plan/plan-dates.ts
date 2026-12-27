import type { Iteration, PatchOperation } from '../../lib/azure-devops.ts'
import { startDateField, targetDateField } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { bulkPatch } from '../backlog/edit/bulk-edits.ts'
import { applyEdit, iterationField, noSprintPath, type ItemEdit } from '../backlog/edit/item-edits.ts'
import { datedSprints, dayOf, isoOf } from '../../lib/sprint-dates.ts'
import type { Span } from './plan-layout.ts'

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

// Each of the team's sprints that has dates, by its iteration path.
export type SprintSpans = ReadonlyMap<string, Span>

export const sprintSpans = (iterations: Iteration[]): SprintSpans =>
  new Map(datedSprints(iterations).flatMap(({ iteration, start, end }) => (iteration ? [[iteration.path, { from: start, to: end + 1 }] as const] : [])))

// Where an item sits on the plan, as in Azure DevOps' own plan: at its dates, with
// its sprint's start or end for a date it lacks (D96, D99). Dates that would then end
// before they start leave it across its sprint. Without both dates or a sprint it
// waits in the tray.
export function spanOf(node: BacklogNode, sprints: SprintSpans): Span | undefined {
  const start = text(node.fields[startDateField])
  const target = text(node.fields[targetDateField])
  if (!start || !target) {
    const sprint = sprints.get(text(node.fields[iterationField]) ?? '')
    if (!sprint) return undefined
    const span = { from: start ? dayOf(start) : sprint.from, to: target ? dayOf(target) + 1 : sprint.to }
    return span.from < span.to ? span : sprint
  }
  const [from, last] = [dayOf(start), dayOf(target)].sort((a, b) => a - b)
  return { from, to: last + 1 }
}

// What a drop changes on one item. `node` is the item as the plan showed it, which
// the write checks against.
export interface PlanChange {
  node: BacklogNode
  edits: ItemEdit[]
}

// Placing an item writes only its Start and Target dates, never the Iteration Path
// (David, 2026-12-14); only `removeEdits` changes that. A date that keeps its day is
// left alone. Without `span` both dates are cleared.
export function datesEdits(node: BacklogNode, span: Span | undefined): ItemEdit[] {
  const wanted: [string, number | undefined][] = [
    [startDateField, span?.from],
    [targetDateField, span && span.to - 1],
  ]
  return wanted.flatMap(([field, day]) => {
    const shown = text(node.fields[field])
    if (shown === undefined && day === undefined) return []
    if (shown !== undefined && day !== undefined && dayOf(shown) === day) return []
    return [{ field, value: day === undefined ? undefined : isoOf(day) }]
  })
}

// The iteration an item gets when it is taken off the plan: the project's root, or
// nothing when its iteration wouldn't put it back on the plan and can stay.
export function iterationOffPlan(node: BacklogNode, sprints: SprintSpans) {
  const path = text(node.fields[iterationField])
  return path && sprints.has(path) ? noSprintPath(path) : undefined
}

// Takes an item off the plan: both dates go, and so does a sprint that would put it back (D96).
export function removeEdits(node: BacklogNode, sprints: SprintSpans): ItemEdit[] {
  const iteration = iterationOffPlan(node, sprints)
  return [...datesEdits(node, undefined), ...(iteration === undefined ? [] : [{ field: iterationField, value: iteration }])]
}

// One PATCH for all of an item's edits. Each field is tested for the value the plan
// showed, so a change made in Azure DevOps meanwhile isn't overwritten unseen, as in D60.
export const planPatch = ({ node, edits }: PlanChange): PatchOperation[] => edits.flatMap((edit) => bulkPatch({ node, edit }))

// The change that puts a saved one back (D98). It starts from the item as the change
// left it, so its tests refuse the undo if Azure DevOps changed a field since.
export const inversePlanChange = ({ node, edits }: PlanChange): PlanChange => ({
  node: edits.reduce((tree, edit) => applyEdit(tree, node.id, edit), [node])[0],
  edits: edits.map(({ field }) => ({ field, value: node.fields[field] as ItemEdit['value'] })),
})
