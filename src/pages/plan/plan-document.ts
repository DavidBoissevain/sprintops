import type { PlanColour } from './plan-colours.ts'
import type { Allocation } from './plan-layout.ts'
import { parseAllocations, parseColours, parseRows } from './plan-storage.ts'

// What a team's delivery plan keeps outside the work items, by item id (D100).
export interface PlanDocument {
  rows: Record<number, number>
  // The share of the team's time per sprint.
  allocations: Record<number, Allocation>
  colours: Record<number, PlanColour>
  // The id of the Delivery Plan whose milestones show; null when "Don't show
  // milestones" was picked, undefined when nothing was picked.
  milestonePlan?: string | null
}

type Changes<T> = Record<number, T | undefined>

// Only the entries that change; undefined removes one. So a save leaves what a
// teammate changed on other items alone.
export interface PlanPatch {
  rows: Changes<number>
  allocations: Changes<Allocation>
  colours: Changes<PlanColour>
  milestonePlan?: string | null
}

export const emptyPlan: PlanDocument = { rows: {}, allocations: {}, colours: {} }

const isEmpty = (record: object) => Object.keys(record).length === 0

export const isEmptyPlan = (plan: PlanDocument | PlanPatch) =>
  isEmpty(plan.rows) && isEmpty(plan.allocations) && isEmpty(plan.colours) && plan.milestonePlan === undefined

// Shares are records themselves; their sprints can come in any order.
function isSame(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => key in right && isSame(left[key], right[key]))
}

function diffRecord<T>(before: Record<number, T>, after: Record<number, T>): Changes<T> {
  const ids = [...new Set([...Object.keys(before), ...Object.keys(after)])].map(Number)
  return Object.fromEntries(ids.filter((id) => !isSame(before[id], after[id])).map((id) => [id, after[id]]))
}

function patchRecord<T>(record: Record<number, T>, changes: Changes<T>): Record<number, T> {
  return Object.fromEntries(Object.entries({ ...record, ...changes }).filter((entry): entry is [string, T] => entry[1] !== undefined))
}

export function diffPlan(before: PlanDocument, after: PlanDocument): PlanPatch {
  return {
    rows: diffRecord(before.rows, after.rows),
    allocations: diffRecord(before.allocations, after.allocations),
    colours: diffRecord(before.colours, after.colours),
    ...(before.milestonePlan === after.milestonePlan ? {} : { milestonePlan: after.milestonePlan }),
  }
}

export const applyPatches = (plan: PlanDocument, patches: PlanPatch[]) =>
  patches.reduce<PlanDocument>(
    (next, patch) => ({
      rows: patchRecord(next.rows, patch.rows),
      allocations: patchRecord(next.allocations, patch.allocations),
      colours: patchRecord(next.colours, patch.colours),
      milestonePlan: patch.milestonePlan === undefined ? next.milestonePlan : patch.milestonePlan,
    }),
    plan,
  )

// The extension SDK drops null on its way to Azure DevOps, so "Don't show
// milestones" is stored as an empty string.
export function toStored({ milestonePlan, ...records }: PlanDocument): Record<string, unknown> {
  return milestonePlan === undefined ? records : { ...records, milestonePlan: milestonePlan ?? '' }
}

// The id goes into a URL, where one like '..' would ask for something else than a plan.
const isPlanId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

// Anyone with the extension can write the document, so nothing in it is trusted.
export function parseStored(stored: Record<string, unknown>): PlanDocument {
  const { milestonePlan } = stored
  return {
    rows: parseRows(stored.rows),
    allocations: parseAllocations(stored.allocations),
    colours: parseColours(stored.colours),
    milestonePlan: milestonePlan === '' ? null : isPlanId(milestonePlan) ? milestonePlan : undefined,
  }
}
