import type { Iteration, PatchOperation } from '../../lib/azure-devops.ts'
import { startDateField, targetDateField } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { iterationField, noSprintPath } from '../backlog/edit/item-edits.ts'
import { datedSprints, dayOf, isoOf } from '../../lib/sprint-dates.ts'
import type { Span } from './plan-layout.ts'

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

// Each of the team's sprints that has dates, by its iteration path.
export type SprintSpans = ReadonlyMap<string, Span>

export const sprintSpans = (iterations: Iteration[]): SprintSpans =>
  new Map(datedSprints(iterations).flatMap(({ iteration, start, end }) => (iteration ? [[iteration.path, { from: start, to: end + 1 }] as const] : [])))

// Where an item sits on the plan: at its dates, or across its sprint when it lacks
// a start or target date, as in Azure DevOps' own plan (D96). Without either it
// waits in the tray.
export function spanOf(node: BacklogNode, sprints: SprintSpans): Span | undefined {
  const start = text(node.fields[startDateField])
  const target = text(node.fields[targetDateField])
  if (!start || !target) return sprints.get(text(node.fields[iterationField]) ?? '')
  const [from, last] = [dayOf(start), dayOf(target)].sort((a, b) => a - b)
  return { from, to: last + 1 }
}

// Placing an item writes only its Start and Target dates, never the Iteration Path
// (David, 2026-12-14); only `removePatch` changes that. Each field is tested for the value the plan showed, so a date
// changed in Azure DevOps meanwhile isn't overwritten unseen, as in D60. A field
// that keeps its day isn't sent. Without `span` both dates are cleared.
export function datesPatch(node: BacklogNode, span: Span | undefined): PatchOperation[] {
  const wanted: [string, number | undefined][] = [
    [startDateField, span?.from],
    [targetDateField, span && span.to - 1],
  ]
  return wanted.flatMap(([field, day]) => {
    const shown = text(node.fields[field])
    if (shown === undefined && day === undefined) return []
    if (shown !== undefined && day !== undefined && dayOf(shown) === day) return []
    const path = `/fields/${field}`
    return [
      ...(shown === undefined ? [] : [{ op: 'test' as const, path, value: shown }]),
      day === undefined ? { op: 'remove' as const, path } : { op: 'add' as const, path, value: isoOf(day) },
    ]
  })
}

// The iteration an item gets when it is taken off the plan: the project's root, or
// nothing when its iteration wouldn't put it back on the plan and can stay.
export function iterationOffPlan(node: BacklogNode, sprints: SprintSpans) {
  const path = text(node.fields[iterationField])
  return path && sprints.has(path) ? noSprintPath(path) : undefined
}

// Takes an item off the plan: both dates go, and so does a sprint that would put it back (D96).
export function removePatch(node: BacklogNode, sprints: SprintSpans): PatchOperation[] {
  const iteration = iterationOffPlan(node, sprints)
  const path = `/fields/${iterationField}`
  return [
    ...datesPatch(node, undefined),
    ...(iteration === undefined
      ? []
      : [
          { op: 'test' as const, path, value: node.fields[iterationField] },
          { op: 'add' as const, path, value: iteration },
        ]),
  ]
}
