import type { Iteration, PatchOperation, WorkItem, WorkItemTypeState } from '../../../lib/azure-devops.ts'
import { firstNameFirst, formatSprintDates } from '../../../lib/presentation.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import type { Person } from '../item-dialog/item-details.ts'

export const titleField = 'System.Title'
export const stateField = 'System.State'
export const assigneeField = 'System.AssignedTo'
export const iterationField = 'System.IterationPath'
export const descriptionField = 'System.Description'

// One field change from the dialog. `undefined` clears the field. An assignee
// is kept as the whole identity, so the cache can show the name before the reload.
export interface ItemEdit {
  field: string
  value: string | number | Person | undefined
}

export const isPerson = (value: unknown): value is Person =>
  typeof value === 'object' && value !== null && typeof (value as Person).uniqueName === 'string'

// The `test` on `/rev` makes Azure DevOps refuse the write with 412 if the item
// changed since it was read. `remove` clears a field; `add ""` works too.
export function fieldPatch(rev: number, { field, value }: ItemEdit): PatchOperation[] {
  const path = `/fields/${field}`
  return [
    { op: 'test', path: '/rev', value: rev },
    value === undefined ? { op: 'remove', path } : { op: 'add', path, value: isPerson(value) ? value.uniqueName : value },
  ]
}

// Azure DevOps accepts -1 as Effort, so the dialog checks it. Empty clears it,
// and a comma works as the decimal mark. Returns nothing for invalid input.
export function parseEffort(text: string): { value: number | undefined } | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return { value: undefined }
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return undefined
  return { value: Number(trimmed.replace(',', '.')) }
}

// Setting Removed stays a DevOps action. Deleting is in the right-click menu (D61).
export const editableStates = (states: WorkItemTypeState[]) => states.filter((state) => state.category !== 'Removed')

// The people on the team's work, from the identities the backlog already loaded,
// plus `extra`, such as the people on the taskboard's tasks. The PAT can't look
// people up, so this is the only list there is.
export function peopleFromBacklog(tree: BacklogNode[], current?: Person, extra: Person[] = []) {
  const people = new Map<string, Person>()
  const add = (person: unknown) => {
    if (isPerson(person) && !people.has(person.uniqueName.toLowerCase())) {
      const { id, displayName, uniqueName, imageUrl } = person
      people.set(uniqueName.toLowerCase(), {
        displayName,
        uniqueName,
        ...(typeof id === 'string' && { id }),
        ...(typeof imageUrl === 'string' && { imageUrl }),
      })
    }
  }

  add(current)
  const visit = (nodes: BacklogNode[]) => {
    for (const node of nodes) {
      add(node.fields[assigneeField])
      visit(node.children)
    }
  }
  visit(tree)
  extra.forEach(add)

  // Sorted by first name, as the names are shown.
  return [...people.values()].sort((a, b) =>
    firstNameFirst(a.displayName).localeCompare(firstNameFirst(b.displayName), undefined, { sensitivity: 'base' }),
  )
}

// "No sprint" writes the root of the item's own path: a path without a separator
// means no sprint, as `iterationLabel` reads it.
export const noSprintPath = (path: string) => path.split('\\')[0]

// The team's sprints, plus "No sprint".
export function iterationOptions(iterations: Iteration[], currentPath: string) {
  const sprints = iterations.map(({ path, attributes: { startDate, finishDate } }) => ({
    path,
    name: path.split('\\').at(-1) ?? path,
    dates: startDate && finishDate ? formatSprintDates(startDate, finishDate) : undefined,
  }))
  return { noSprint: noSprintPath(currentPath), sprints }
}

export function applyToWorkItem(workItem: WorkItem, { field, value }: ItemEdit): WorkItem {
  const fields = { ...workItem.fields }
  if (value === undefined) delete fields[field]
  else fields[field] = value
  return { ...workItem, fields }
}

// The backlog row as it should look once the edit has been saved.
export function applyEdit(tree: BacklogNode[], id: number, edit: ItemEdit): BacklogNode[] {
  return tree.map((node) => {
    if (node.id !== id) return { ...node, children: applyEdit(node.children, id, edit) }

    const { field, value } = edit
    const fields = { ...node.fields }
    if (value === undefined) delete fields[field]
    else fields[field] = value

    return {
      ...node,
      fields,
      ...(field === titleField && { title: value as string }),
      ...(field === stateField && { state: value as string }),
      ...(field === assigneeField && { assignedTo: isPerson(value) ? value.displayName : undefined }),
    }
  })
}
