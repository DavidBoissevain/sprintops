import type { PatchOperation } from '../../lib/azure-devops.ts'
import { startDateField, targetDateField } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { dayOf, isoOf } from '../../lib/sprint-dates.ts'
import type { Span } from './plan-layout.ts'

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

// Where an item sits on the plan, or nothing when it lacks a start or target
// date: those wait in the tray (David, 2026-12-14).
export function spanOf(node: BacklogNode): Span | undefined {
  const start = text(node.fields[startDateField])
  const target = text(node.fields[targetDateField])
  if (!start || !target) return undefined
  const [from, last] = [dayOf(start), dayOf(target)].sort((a, b) => a - b)
  return { from, to: last + 1 }
}

// The plan writes only Start and Target dates, never the Iteration Path (David,
// 2026-12-14). Each field is tested for the value the plan showed, so a date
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
