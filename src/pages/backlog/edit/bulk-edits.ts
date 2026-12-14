import type { PatchOperation, WorkItemTypeState } from '../../../lib/azure-devops.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { applyEdit, assigneeField, isPerson, stateField, type ItemEdit } from './item-edits.ts'

// One item's change from the right-click menu. `node` is the row as the backlog
// showed it, which the write checks against.
export interface ItemChange {
  node: BacklogNode
  edit: ItemEdit
}

type Value = string | number | undefined

// A person is sent and compared by `uniqueName`, as the dialog writes them (D54).
const sendable = (value: unknown): Value => {
  if (isPerson(value)) return value.uniqueName
  return typeof value === 'string' || typeof value === 'number' ? value : undefined
}

// What the row shows for a field, in the form a write sends.
export const shownValue = (node: BacklogNode, field: string): Value => sendable(field === stateField ? node.state : node.fields[field])

// Email addresses differ in case between Azure DevOps' answers.
function same(field: string, a: Value, b: Value) {
  if (field === assigneeField && typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase()
  return a === b
}

export const hasValue = (node: BacklogNode, field: string, value: ItemEdit['value']) => same(field, shownValue(node, field), sendable(value))

// The changes to send, leaving out items that already have the value.
// `valueFor` gives each item its own value, as "No sprint" needs.
export function changesFor(nodes: BacklogNode[], field: string, valueFor: (node: BacklogNode) => ItemEdit['value']): ItemChange[] {
  return nodes.flatMap((node) => {
    const value = valueFor(node)
    return hasValue(node, field, value) ? [] : [{ node, edit: { field, value } }]
  })
}

// A person is only equal to "Display Name <uniqueName>", in the case Azure DevOps
// stored, which is the case the row's own identity has. A bare `uniqueName` never is.
const testValue = (node: BacklogNode, field: string): Value => {
  const value = field === stateField ? node.state : node.fields[field]
  return isPerson(value) ? `${value.displayName} <${value.uniqueName}>` : sendable(value)
}

// The `test` refuses the write if the field no longer holds what the backlog
// showed, so a change made in Azure DevOps meanwhile isn't overwritten unseen.
// Other fields changing doesn't block it, unlike a `test` on `/rev` (D60).
// An empty field isn't tested: Azure DevOps has no value to compare.
export function bulkPatch({ node, edit: { field, value } }: ItemChange): PatchOperation[] {
  const path = `/fields/${field}`
  const shown = testValue(node, field)
  return [
    ...(shown === undefined ? [] : [{ op: 'test' as const, path, value: shown }]),
    value === undefined ? { op: 'remove', path } : { op: 'add', path, value: sendable(value) },
  ]
}

// The changes that put saved changes back. Each starts from the row as the
// change left it, so its `test` refuses the undo if Azure DevOps changed the field since.
export function inverseChanges(changes: ItemChange[]): ItemChange[] {
  return changes.map(({ node, edit }) => ({
    node: applyEdit([node], node.id, edit)[0],
    edit: { field: edit.field, value: (edit.field === stateField ? node.state : node.fields[edit.field]) as ItemEdit['value'] },
  }))
}

// The states every selected type has, in the first type's order. Removed is
// already left out (`editableStates`).
export function sharedStates(statesPerType: WorkItemTypeState[][]): WorkItemTypeState[] {
  const [first = [], ...rest] = statesPerType
  return first.filter(({ name }) => rest.every((states) => states.some((state) => state.name === name)))
}
