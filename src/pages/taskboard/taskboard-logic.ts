import type { Iteration, PatchOperation, TaskboardColumn, WorkItemTypeState } from '../../lib/azure-devops.ts'
import { firstNameFirst, progressOf, type StateCategories } from '../../lib/presentation.ts'
import type { BacklogItem, BacklogNode } from '../backlog/backlog-tree.ts'
import { assigneeField, editableStates, isPerson, iterationField, peopleFromBacklog, stateField, titleField, type ItemEdit } from '../backlog/edit/item-edits.ts'
import type { Column } from '../backlog/table/backlog-columns.ts'

export const doTitle = 'do'
export const remainingWorkField = 'Microsoft.VSTS.Scheduling.RemainingWork'
const childParentLink = 'System.LinkTypes.Hierarchy-Reverse'

export interface Person {
  id?: string
  // As Azure DevOps sends it, "Last, First".
  displayName: string
  uniqueName: string
  imageUrl?: string
}

export interface BoardItem {
  id: number
  title: string
  type: string
  state: string
  assignedTo?: Person
  areaPath: string
  iterationPath: string
  order?: number
  parent?: number
  // Backlog items only.
  effort?: number
  // Tasks only.
  remaining?: number
  // Raw values of the list's column fields, by reference name, as loaded.
  fields?: Record<string, unknown>
}

export interface BoardTask extends BoardItem {
  // The id of the taskboard column it is in.
  column: string
}

export interface Board {
  columns: TaskboardColumn[]
  // The sprint's backlog items, in backlog order.
  items: BoardItem[]
  // Its tasks, in backlog order.
  tasks: BoardTask[]
  // The type a new task gets.
  taskType: string
  // The field backlog items keep their effort in, such as Microsoft.VSTS.Scheduling.Effort.
  effortField: string
  // Whether the team customized its taskboard columns. If not, each column is one
  // state, and Azure DevOps keeps no column per task.
  customized: boolean
  // The backlog item types and the task types, for the list's levels.
  itemTypes: string[]
  taskTypes: string[]
  // The columns the list can show: those whose field the team's types have.
  listColumns: Column[]
  // The category of each state, so a finished item is known in every process.
  stateCategories: StateCategories
}

// The Person filter's value for everyone.
export const everyone = 'all'
// A person's key in the filter; '' is nobody.
export const personKey = (person: Person | undefined) => person?.uniqueName.toLowerCase() ?? ''

export interface Row {
  key: string
  kind: 'item' | 'unparented'
  item?: BoardItem
  tasks: BoardTask[]
  // The row's tasks per column, in the board's column order.
  cells: BoardTask[][]
}

// Backlog order: by the order field, items without one last, ties by id.
export function byOrder(a: BoardItem, b: BoardItem) {
  if (a.order !== b.order) {
    if (a.order === undefined) return 1
    if (b.order === undefined) return -1
    return a.order - b.order
  }
  return a.id - b.id
}

const categoryOrder = ['Proposed', 'InProgress', 'Resolved', 'Completed']

// The columns of a team Azure DevOps sends none for (D107): one per state of its task
// types, from not started to done. A state several types have is one column.
export function columnsFromStates(types: { type: string; states: WorkItemTypeState[] }[]): TaskboardColumn[] {
  const columns = new Map<string, { category: string; mappings: TaskboardColumn['mappings'] }>()
  for (const { type, states } of types) {
    for (const { name, category } of editableStates(states)) {
      const column = columns.get(name) ?? { category, mappings: [] }
      column.mappings.push({ workItemType: type, state: name })
      columns.set(name, column)
    }
  }
  // States of one category keep their workflow order.
  return [...columns]
    .sort(([, a], [, b]) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category))
    .map(([name, { mappings }], order) => ({ id: name, name, order, mappings }))
}

// The column Azure DevOps put the task in; else the first one whose mapping fits its
// type and state; else the first column.
export function columnOf(task: Pick<BoardItem, 'id' | 'type' | 'state'>, columns: TaskboardColumn[], positions: Map<number, string>) {
  const placed = positions.get(task.id)
  if (placed && columns.some((column) => column.id === placed)) return placed
  const mapped = columns.find((column) => column.mappings.some((mapping) => mapping.workItemType === task.type && mapping.state === task.state))
  return mapped?.id ?? columns[0]?.id ?? ''
}

const cellsOf = (columns: TaskboardColumn[], tasks: BoardTask[]) => columns.map((column) => tasks.filter((task) => task.column === column.id))

const byName = (a: Person, b: Person) => firstNameFirst(a.displayName).localeCompare(firstNameFirst(b.displayName))

// Everyone with a task in the sprint, by first name, and whether any task is unassigned.
export function peopleOf(board: Board) {
  const people = new Map<string, Person>()
  for (const task of board.tasks) if (task.assignedTo) people.set(personKey(task.assignedTo), task.assignedTo)
  return { people: [...people.values()].sort(byName), unassigned: board.tasks.some((task) => !task.assignedTo) }
}

// The Unparented row's key.
export const unparentedKey = 'b:'

// The board's rows: one per backlog item, then "Unparented" for tasks whose parent
// isn't in the sprint. With a person picked, only their tasks show, and rows without
// any are left out.
export function buildRows(board: Board, person: string): Row[] {
  const picked = person !== everyone
  const tasks = picked ? board.tasks.filter((task) => personKey(task.assignedTo) === person) : board.tasks
  const row = (key: string, kind: Row['kind'], rowTasks: BoardTask[], extra: Partial<Row> = {}): Row => ({
    key,
    kind,
    tasks: rowTasks,
    cells: cellsOf(board.columns, rowTasks),
    ...extra,
  })

  const ids = new Set(board.items.map((item) => item.id))
  const rows = board.items.map((item) => row(`b:${item.id}`, 'item', tasks.filter((task) => task.parent === item.id), { item }))
  const loose = tasks.filter((task) => task.parent === undefined || !ids.has(task.parent))
  if (loose.length) rows.push(row(unparentedKey, 'unparented', loose))
  return picked ? rows.filter((r) => r.tasks.length > 0) : rows
}

// The keys of the rows that start folded, as in Azure DevOps: the backlog item and all
// its tasks are completed. An item that is done with a task still open stays open, and
// so does Unparented.
export function finishedRowKeys(board: Board) {
  const finished = (item: BoardItem) => progressOf(item.state, board.stateCategories) === 1
  return buildRows(board, everyone).flatMap(({ key, item, tasks }) => (item && finished(item) && tasks.every(finished) ? [key] : []))
}

// Tasks in the last column count as done.
export function doneCount(row: Row) {
  return row.cells.at(-1)?.length ?? 0
}

const isDoTask = (task: BoardItem) => task.title.trim().toLowerCase() === doTitle

// A backlog item needs a "do" task when none of its tasks is titled "do", in any case.
// Other tasks, such as a review or a reminder, don't count.
export const needsDoTask = (item: BoardItem, tasks: BoardItem[]) => !tasks.some((task) => task.parent === item.id && isDoTask(task))

export const doTaskCandidates = (board: Board) => board.items.filter((item) => needsDoTask(item, board.tasks))

// A "do" task under the item, in its sprint and area, assigned like it, with its
// effort as remaining work. The state is the type's first one (To Do).
export function doTaskOperations(item: BoardItem, parentUrl: string): PatchOperation[] {
  return [
    { op: 'add', path: '/fields/System.Title', value: doTitle },
    { op: 'add', path: '/fields/System.AreaPath', value: item.areaPath },
    { op: 'add', path: '/fields/System.IterationPath', value: item.iterationPath },
    ...(item.assignedTo ? [{ op: 'add' as const, path: '/fields/System.AssignedTo', value: item.assignedTo.uniqueName }] : []),
    ...(item.effort !== undefined ? [{ op: 'add' as const, path: `/fields/${remainingWorkField}`, value: item.effort }] : []),
    { op: 'add', path: '/relations/-', value: { rel: childParentLink, url: parentUrl } },
  ]
}

// A task typed on the board: its title, and whoever was picked on the card.
export interface NewTask {
  item: BoardItem
  title: string
  assignedTo?: Person
}

// A task added on the board under the item, in its sprint and area. As in Azure
// DevOps, it gets no remaining work and the type's first state, and is assigned
// only when someone was picked on the card.
export function newTaskOperations({ item, title, assignedTo }: NewTask, parentUrl: string): PatchOperation[] {
  return [
    { op: 'add', path: '/fields/System.Title', value: title },
    { op: 'add', path: '/fields/System.AreaPath', value: item.areaPath },
    { op: 'add', path: '/fields/System.IterationPath', value: item.iterationPath },
    ...(assignedTo ? [{ op: 'add' as const, path: '/fields/System.AssignedTo', value: assignedTo.uniqueName }] : []),
    { op: 'add', path: '/relations/-', value: { rel: childParentLink, url: parentUrl } },
  ]
}

// The item's first made task in backlog order, which a new task goes above, so it
// shows at the top of its cell as in Azure DevOps.
export const firstTaskOf = (board: Board, item: BoardItem) => board.tasks.find((task) => task.parent === item.id && !isPendingId(task.id))?.id

// A task still being made has a temporary id below 0 until Azure DevOps gives it one.
export const isPendingId = (id: number) => id < 0

// The card a new task shows as at once, at the top of its row's first column, as
// it will be once made: the type's first state, in the item's sprint and area.
export function pendingTask(board: Board, { item, title, assignedTo }: NewTask, id: number): BoardTask {
  const column = board.columns[0]
  return {
    id,
    title,
    type: board.taskType,
    state: column?.mappings.find((mapping) => mapping.workItemType === board.taskType)?.state ?? '',
    assignedTo,
    areaPath: item.areaPath,
    iterationPath: item.iterationPath,
    parent: item.id,
    column: column?.id ?? '',
  }
}

export const withPendingTask = (board: Board, task: BoardTask): Board => ({ ...board, tasks: [task, ...board.tasks] })

// The pending card becomes the made task, in its place, so it never shows twice.
// If a reload has dropped it, the task goes on top; if the reload already has the
// task, only the pending card goes.
export function settlePendingTask(board: Board, pending: BoardTask, id: number): Board {
  if (board.tasks.some((task) => task.id === id)) return withoutTasks(board, new Set([pending.id]))
  if (!board.tasks.some((task) => task.id === pending.id)) return withPendingTask(board, { ...pending, id })
  return { ...board, tasks: board.tasks.map((task) => (task.id === pending.id ? { ...task, id } : task)) }
}

// The board without these tasks, such as a card still being made that failed.
export const withoutTasks = (board: Board, ids: Set<number>): Board => ({ ...board, tasks: board.tasks.filter((task) => !ids.has(task.id)) })

// The board without these backlog items and tasks, such as once they are deleted.
// Tasks of a deleted item that stay show under Unparented until the reload.
export const withoutBoardItems = (board: Board, ids: ReadonlySet<number>): Board => ({
  ...board,
  items: board.items.filter((item) => !ids.has(item.id)),
  tasks: board.tasks.filter((task) => !ids.has(task.id)),
})

export const isTask = (board: Board, item: BoardItem) => board.tasks.some((task) => task.id === item.id)

// The board as it should look once the edit has been saved. A task that changes
// state moves to the first column mapped to its new state; the reload afterwards
// puts it where Azure DevOps keeps it.
export function applyBoardEdit(board: Board, id: number, { field, value }: ItemEdit): Board {
  const change = <T extends BoardItem>(item: T): T => {
    if (item.id !== id) return item
    if (field === titleField) return { ...item, title: value as string }
    if (field === stateField) return { ...item, state: value as string }
    if (field === assigneeField) {
      const person = isPerson(value) ? { displayName: value.displayName, uniqueName: value.uniqueName, imageUrl: value.imageUrl } : undefined
      return { ...item, assignedTo: person }
    }
    if (field === remainingWorkField) return { ...item, remaining: value as number | undefined }
    if (field === board.effortField) return { ...item, effort: value as number | undefined }
    return item
  }
  return {
    ...board,
    items: board.items.map(change),
    tasks: board.tasks.map((task) => {
      const changed = change(task)
      return changed !== task && field === stateField ? { ...changed, column: columnOf(changed, board.columns, new Map()) } : changed
    }),
  }
}

// A task card being dragged: which task, and the row it sits in.
export const taskDragKind = 'taskboard-task'
export interface TaskDragData {
  kind: typeof taskDragKind
  id: number
  rowKey: string
  column: string
}
export const isTaskDrag = (data: Record<string | symbol, unknown>) => data.kind === taskDragKind
export const taskDragData = (data: Record<string | symbol, unknown>) => data as unknown as TaskDragData

// Where a card is dropped: a cell, by its row and column.
export interface CellDropData {
  rowKey: string
  column: string
}

// A card moves only between the columns of its own row.
export const canDropInCell = (drag: TaskDragData, cell: CellDropData) => drag.rowKey === cell.rowKey && drag.column !== cell.column

// Where a card is dropped on another card: above (top) or below (bottom) it.
export type CardEdge = 'top' | 'bottom'
export interface CardDropData {
  rowKey: string
  column: string
  id: number
  edge: CardEdge
}
export const isCardDrop = (data: Record<string | symbol, unknown>) => data.edge === 'top' || data.edge === 'bottom'

// Where a task goes among its parent's children, as Azure DevOps's reorder takes it:
// between two tasks, 0 at either end.
export interface TaskPlace {
  previousId: number
  nextId: number
}

// A card goes above or below another card of its own row. The Unparented row's tasks
// have no parent in common to be ordered under, so they only change column.
export const canDropOnCard = (drag: TaskDragData, card: Pick<CardDropData, 'rowKey' | 'id'>) =>
  drag.rowKey === card.rowKey && drag.id !== card.id && card.rowKey !== unparentedKey

// The place a card dropped on the target's edge gets, from the cards around it in the
// target's cell (`cellIds`, top to bottom, as shown). Nothing when the card is already
// there: in the same cell, between the same two cards.
export function taskPlace(cellIds: number[], draggedId: number, targetId: number, edge: CardEdge): TaskPlace | undefined {
  const others = cellIds.filter((id) => id !== draggedId)
  const at = others.indexOf(targetId)
  if (at < 0) return undefined
  const index = edge === 'top' ? at : at + 1
  const previousId = others[index - 1] ?? 0
  const nextId = others[index] ?? 0
  const from = cellIds.indexOf(draggedId)
  if (from >= 0 && (cellIds[from - 1] ?? 0) === previousId && (cellIds[from + 1] ?? 0) === nextId) return undefined
  return { previousId, nextId }
}

// The state the column stands for with the task's type; the task's own state when
// the column has none for it.
export const stateForColumn = (task: Pick<BoardItem, 'type' | 'state'>, column: TaskboardColumn) =>
  column.mappings.find((mapping) => mapping.workItemType === task.type)?.state ?? task.state

// The board as it should look once the task is in the column, with the column's
// state. The reload afterwards shows what Azure DevOps keeps.
export function applyColumnMove(board: Board, id: number, columnId: string): Board {
  const column = board.columns.find((candidate) => candidate.id === columnId)
  if (!column) return board
  return {
    ...board,
    tasks: board.tasks.map((task) => (task.id === id ? { ...task, column: column.id, state: stateForColumn(task, column) } : task)),
  }
}

// The board once the task is in the column and, with a place, between those two tasks.
// The cells are taken from the tasks in this order, so the card shows there at once.
export function applyTaskMove(board: Board, id: number, columnId: string, place?: TaskPlace): Board {
  const moved = applyColumnMove(board, id, columnId)
  const task = moved.tasks.find((candidate) => candidate.id === id)
  if (moved === board || !place || !task) return moved
  const rest = moved.tasks.filter((candidate) => candidate.id !== id)
  const after = rest.findIndex((candidate) => candidate.id === place.previousId)
  const before = rest.findIndex((candidate) => candidate.id === place.nextId)
  const index = after >= 0 ? after + 1 : before
  if (index < 0) return moved
  return { ...moved, tasks: [...rest.slice(0, index), task, ...rest.slice(index)] }
}

// The item as a backlog row, so the backlog's right-click writes (`changesFor`,
// `bulkPatch`) can check and send its fields, and the list can show them. The
// fields the board keeps itself win over the loaded ones, since edits change those at once.
export function asNode(item: BoardItem, effortField: string): BacklogNode {
  const fields: Record<string, unknown> = { ...item.fields, [iterationField]: item.iterationPath }
  const set = (field: string, value: unknown) => {
    if (value === undefined) delete fields[field]
    else fields[field] = value
  }
  set(assigneeField, item.assignedTo)
  set(effortField, item.effort)
  set(remainingWorkField, item.remaining)
  return { ...toDialogItem(item), fields, children: [] }
}

// The item as the item dialog takes it.
export const toDialogItem = (item: BoardItem): BacklogItem => ({
  id: item.id,
  title: item.title,
  type: item.type,
  state: item.state,
  assignedTo: item.assignedTo?.displayName,
  order: item.order,
  parent: item.parent,
  fields: {},
})

// Who a card can be assigned to: the people on the backlog and on the board, by first name.
export const assignablePeople = (board: Board, tree: BacklogNode[]) =>
  peopleFromBacklog(
    tree,
    undefined,
    [...board.items, ...board.tasks].flatMap((item) => (item.assignedTo ? [item.assignedTo] : [])),
  )

// How many past sprints the sprint picker still offers.
export const recentPastSprints = 3

// The sprints the picker offers: the current and future ones, the last few past ones,
// and the picked one, in the order Azure DevOps gives them (by date).
export function pickableSprints(iterations: Iteration[], pickedId?: string, keepPast = recentPastSprints) {
  const past = iterations.filter((iteration) => iteration.attributes.timeFrame === 'past')
  const hidden = new Set(past.slice(0, Math.max(past.length - keepPast, 0)))
  return iterations.filter((iteration) => !hidden.has(iteration) || iteration.id === pickedId)
}

// How a sprint is written in the address (D114): by name, or by id when the team has
// another sprint of that name, in another folder.
export function addressOfSprint(iterations: Iteration[], id: string) {
  const name = iterations.find((iteration) => iteration.id === id)?.name
  return name !== undefined && iterations.filter((iteration) => iteration.name === name).length === 1 ? name : id
}

// The sprint an address means. A name two sprints share means neither, rather than
// perhaps the wrong one.
export function sprintFromAddress(iterations: Iteration[], address: string | undefined) {
  const named = iterations.filter((iteration) => iteration.name === address)
  return named.length === 1 ? named[0] : iterations.find((iteration) => iteration.id === address)
}

// The sprint the page opens on: the current one, else the next, else the last.
export function defaultSprint(iterations: Iteration[]) {
  return (
    iterations.find((iteration) => iteration.attributes.timeFrame === 'current') ??
    iterations.find((iteration) => iteration.attributes.timeFrame === 'future') ??
    iterations.at(-1)
  )
}
