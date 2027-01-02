import { describe, expect, it } from 'vitest'
import type { Iteration, TaskboardColumn } from '../../../lib/azure-devops.ts'
import { bulkPatch, changesFor } from '../../../pages/backlog/edit/bulk-edits.ts'
import {
  applyBoardEdit,
  applyColumnMove,
  applyTaskMove,
  canDropInCell,
  canDropOnCard,
  isCardDrop,
  taskPlace,
  asNode,
  assignablePeople,
  buildRows,
  addressOfSprint,
  byOrder,
  columnOf,
  columnsFromStates,
  defaultSprint,
  doneCount,
  doTaskCandidates,
  doTaskOperations,
  everyone,
  finishedRowKeys,
  firstTaskOf,
  needsDoTask,
  newTaskOperations,
  isPendingId,
  peopleOf,
  pendingTask,
  personKey,
  pickableSprints,
  remainingWorkField,
  stateForColumn,
  taskDragKind,
  toDialogItem,
  settlePendingTask,
  sprintFromAddress,
  withoutTasks,
  withPendingTask,
  type Board,
  type BoardItem,
  type BoardTask,
  type Person,
} from '../../../pages/taskboard/taskboard-logic.ts'

const columns: TaskboardColumn[] = [
  { id: 'todo', name: 'To Do', order: 0, mappings: [{ workItemType: 'Task', state: 'To Do' }, { workItemType: 'Bug', state: 'New' }] },
  { id: 'doing', name: 'In Progress', order: 1, mappings: [{ workItemType: 'Task', state: 'In Progress' }] },
  { id: 'review', name: 'Review', order: 2, mappings: [{ workItemType: 'Task', state: 'In Progress' }] },
  { id: 'done', name: 'Done', order: 3, mappings: [{ workItemType: 'Task', state: 'Done' }] },
]

const lotte: Person = { displayName: 'Visser, Lotte', uniqueName: 'Lotte.Visser@example.com' }
const ruben: Person = { displayName: 'Bakker, Ruben', uniqueName: 'ruben.bakker@example.com' }

const item = (id: number, extra: Partial<BoardItem> = {}): BoardItem => ({
  id,
  title: `Item ${id}`,
  type: 'Product Backlog Item',
  state: 'Committed',
  areaPath: 'Fabrikam\\Data',
  iterationPath: 'Fabrikam\\Sprint 10',
  ...extra,
})

const task = (id: number, parent: number | undefined, column: string, extra: Partial<BoardTask> = {}): BoardTask => ({
  ...item(id, { type: 'Task', state: 'To Do', title: 'do', parent }),
  column,
  ...extra,
})

const board: Board = {
  columns,
  items: [item(1, { assignedTo: lotte, effort: 8 }), item(2)],
  tasks: [
    task(11, 1, 'todo', { assignedTo: lotte, remaining: 3 }),
    task(12, 1, 'done', { title: 'Review Ruben', assignedTo: ruben }),
    task(13, 99, 'doing', { assignedTo: ruben, remaining: 2 }),
    task(14, undefined, 'todo'),
  ],
  taskType: 'Task',
  customized: true,
  effortField: 'Microsoft.VSTS.Scheduling.Effort',
  itemTypes: ['Product Backlog Item'],
  taskTypes: ['Task'],
  listColumns: [],
  stateCategories: {},
}

describe('columnOf', () => {
  it('uses the column Azure DevOps keeps, even when two columns share the state', () => {
    expect(columnOf({ id: 5, type: 'Task', state: 'In Progress' }, columns, new Map([[5, 'review']]))).toBe('review')
  })

  it('falls back to the first column mapping the type and state', () => {
    expect(columnOf({ id: 5, type: 'Task', state: 'In Progress' }, columns, new Map())).toBe('doing')
    expect(columnOf({ id: 5, type: 'Bug', state: 'New' }, columns, new Map())).toBe('todo')
  })

  it('ignores a column that no longer exists, and ends in the first column', () => {
    expect(columnOf({ id: 5, type: 'Task', state: 'Odd' }, columns, new Map([[5, 'gone']]))).toBe('todo')
  })
})

describe('columnsFromStates', () => {
  const state = (name: string, category: string) => ({ name, category, color: 'b2b2b2' })

  it('gives a column per state, in workflow order', () => {
    const states = [state('To Do', 'Proposed'), state('Doing', 'InProgress'), state('Done', 'Completed')]

    expect(columnsFromStates([{ type: 'Task', states }])).toEqual([
      { id: 'To Do', name: 'To Do', order: 0, mappings: [{ workItemType: 'Task', state: 'To Do' }] },
      { id: 'Doing', name: 'Doing', order: 1, mappings: [{ workItemType: 'Task', state: 'Doing' }] },
      { id: 'Done', name: 'Done', order: 2, mappings: [{ workItemType: 'Task', state: 'Done' }] },
    ])
  })

  it('leaves out Removed', () => {
    const states = [state('New', 'Proposed'), state('Closed', 'Completed'), state('Removed', 'Removed')]

    expect(columnsFromStates([{ type: 'Task', states }]).map(({ name }) => name)).toEqual(['New', 'Closed'])
  })

  it('joins the states of Tasks and Bugs, from not started to done', () => {
    const result = columnsFromStates([
      { type: 'Task', states: [state('New', 'Proposed'), state('Active', 'InProgress'), state('Closed', 'Completed')] },
      { type: 'Bug', states: [state('New', 'Proposed'), state('Active', 'InProgress'), state('Resolved', 'Resolved'), state('Closed', 'Completed')] },
    ])

    expect(result.map(({ name }) => name)).toEqual(['New', 'Active', 'Resolved', 'Closed'])
    expect(result[0].mappings).toEqual([
      { workItemType: 'Task', state: 'New' },
      { workItemType: 'Bug', state: 'New' },
    ])
    expect(result[2].mappings).toEqual([{ workItemType: 'Bug', state: 'Resolved' }])
  })
})

describe('byOrder', () => {
  it('sorts by order, items without one last, ties by id', () => {
    const sorted = [item(3), item(2, { order: 5 }), item(1, { order: 5 }), item(4, { order: 1 })].sort(byOrder)
    expect(sorted.map((it) => it.id)).toEqual([4, 1, 2, 3])
  })
})

describe('buildRows', () => {
  it('gives a row per item, then Unparented for tasks whose parent is not in the sprint', () => {
    const rows = buildRows(board, everyone)
    expect(rows.map((row) => row.key)).toEqual(['b:1', 'b:2', 'b:'])
    expect(rows[0].cells.map((cell) => cell.map((t) => t.id))).toEqual([[11], [], [], [12]])
    expect(rows[1].tasks).toEqual([])
    expect(rows[2].kind).toBe('unparented')
    expect(rows[2].tasks.map((t) => t.id)).toEqual([13, 14])
  })

  it('shows only the picked person\'s tasks and leaves out rows without any', () => {
    const rows = buildRows(board, personKey(ruben))
    expect(rows.map((row) => row.key)).toEqual(['b:1', 'b:'])
    expect(rows[0].tasks.map((t) => t.id)).toEqual([12])
  })

  it('matches the picked person regardless of email case', () => {
    expect(buildRows(board, 'lotte.visser@example.com').map((row) => row.key)).toEqual(['b:1'])
  })

  it('counts tasks in the last column as done', () => {
    expect(doneCount(buildRows(board, everyone)[0])).toBe(1)
  })
})

describe('finishedRowKeys', () => {
  const finishedIn = (items: BoardItem[], tasks: BoardTask[]) => finishedRowKeys({ ...board, items, tasks, stateCategories: { Closed: 'Completed', Active: 'InProgress' } })

  it('gives the items that are done with all their tasks', () => {
    expect(finishedIn([item(1, { state: 'Done' }), item(2)], [task(11, 1, 'done', { state: 'Done' }), task(12, 2, 'done', { state: 'Done' })])).toEqual(['b:1'])
  })

  it('leaves out a done item with a task still open', () => {
    expect(finishedIn([item(1, { state: 'Done' })], [task(11, 1, 'done', { state: 'Done' }), task(12, 1, 'todo')])).toEqual([])
  })

  it('gives a done item without tasks', () => {
    expect(finishedIn([item(1, { state: 'Done' })], [])).toEqual(['b:1'])
  })

  it("goes by the state's category in other processes", () => {
    expect(finishedIn([item(1, { state: 'Closed' }), item(2, { state: 'Active' })], [task(11, 1, 'done', { state: 'Closed' })])).toEqual(['b:1'])
  })

  it('leaves out Unparented', () => {
    expect(finishedIn([], [task(11, undefined, 'done', { state: 'Done' })])).toEqual([])
  })
})

describe('peopleOf', () => {
  it('lists the people with tasks, and whether any task is unassigned', () => {
    const { people, unassigned } = peopleOf(board)
    expect(people.map((p) => p.uniqueName)).toEqual([lotte.uniqueName, ruben.uniqueName])
    expect(unassigned).toBe(true)
  })
})

describe('do tasks', () => {
  it('counts a task titled "do" in any case, with spaces around', () => {
    expect(needsDoTask(item(1), [task(5, 1, 'todo', { title: ' Do ' })])).toBe(false)
    expect(needsDoTask(item(1), [task(5, 1, 'todo', { title: 'DO' })])).toBe(false)
  })

  it('still needs one when the item only has other tasks', () => {
    expect(needsDoTask(item(1), [task(5, 1, 'todo', { title: 'Review Lotte' }), task(6, 2, 'todo')])).toBe(true)
  })

  it('lists the items without a do task', () => {
    expect(doTaskCandidates(board).map((it) => it.id)).toEqual([2])
  })

  it('makes a do task assigned like its item, with its effort as remaining work', () => {
    const operations = doTaskOperations(item(1, { assignedTo: lotte, effort: 8 }), 'https://dev.azure.com/org/_apis/wit/workItems/1')
    expect(operations).toEqual([
      { op: 'add', path: '/fields/System.Title', value: 'do' },
      { op: 'add', path: '/fields/System.AreaPath', value: 'Fabrikam\\Data' },
      { op: 'add', path: '/fields/System.IterationPath', value: 'Fabrikam\\Sprint 10' },
      { op: 'add', path: '/fields/System.AssignedTo', value: 'Lotte.Visser@example.com' },
      { op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.RemainingWork', value: 8 },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/org/_apis/wit/workItems/1' } },
    ])
  })

  it('leaves out assignee and hours when the item has none', () => {
    const paths = doTaskOperations(item(2), 'url').map((operation) => operation.path)
    expect(paths).not.toContain('/fields/System.AssignedTo')
    expect(paths).not.toContain('/fields/Microsoft.VSTS.Scheduling.RemainingWork')
  })

  it('keeps an effort of 0', () => {
    expect(doTaskOperations(item(2, { effort: 0 }), 'url')).toContainEqual({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.RemainingWork', value: 0 })
  })
})

describe('newTaskOperations', () => {
  it('makes the typed task under the item, in its sprint and area', () => {
    expect(newTaskOperations({ item: item(1), title: 'Write tests' }, 'https://dev.azure.com/org/_apis/wit/workItems/1')).toEqual([
      { op: 'add', path: '/fields/System.Title', value: 'Write tests' },
      { op: 'add', path: '/fields/System.AreaPath', value: 'Fabrikam\\Data' },
      { op: 'add', path: '/fields/System.IterationPath', value: 'Fabrikam\\Sprint 10' },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/org/_apis/wit/workItems/1' } },
    ])
  })

  it("takes neither the item's assignee nor its effort, as in Azure DevOps", () => {
    const paths = newTaskOperations({ item: item(1, { assignedTo: lotte, effort: 8 }), title: 'Write tests' }, 'url').map((operation) => operation.path)
    expect(paths).not.toContain('/fields/System.AssignedTo')
    expect(paths).not.toContain('/fields/Microsoft.VSTS.Scheduling.RemainingWork')
  })

  it('assigns whoever was picked on the card', () => {
    expect(newTaskOperations({ item: item(1), title: 'Write tests', assignedTo: lotte }, 'url')).toContainEqual({
      op: 'add',
      path: '/fields/System.AssignedTo',
      value: 'Lotte.Visser@example.com',
    })
  })
})

describe('firstTaskOf', () => {
  it("gives the item's first task in backlog order, and nothing when it has none", () => {
    const board = { tasks: [task(10, 2, 'todo'), task(11, 1, 'doing'), task(12, 1, 'todo')] } as Board
    expect(firstTaskOf(board, item(1))).toBe(11)
    expect(firstTaskOf(board, item(3))).toBeUndefined()
  })
})

describe('pending tasks', () => {
  const made = pendingTask(board, { item: item(1, { areaPath: 'Fabrikam\\Data', iterationPath: 'Fabrikam\\Sprint 10' }), title: 'New', assignedTo: ruben }, -1)

  it("shows as the task will be: in the first column with its state, under the item, in its sprint and area", () => {
    expect(made).toEqual({
      id: -1,
      title: 'New',
      type: 'Task',
      state: 'To Do',
      assignedTo: ruben,
      areaPath: 'Fabrikam\\Data',
      iterationPath: 'Fabrikam\\Sprint 10',
      parent: 1,
      column: 'todo',
    })
    expect(isPendingId(made.id)).toBe(true)
    expect(isPendingId(11)).toBe(false)
  })

  it('goes on top, and the first made task skips it', () => {
    const next = withPendingTask(board, made)
    expect(buildRows(next, everyone)[0].cells[0].map(({ id }) => id)).toEqual([-1, 11])
    expect(firstTaskOf(next, item(1))).toBe(11)
  })

  it('takes the real id in its place, once', () => {
    const next = withPendingTask(board, made)
    expect(settlePendingTask(next, made, 50).tasks.map(({ id }) => id)).toEqual([50, 11, 12, 13, 14])
    // A reload dropped the pending card: the task goes on top.
    expect(settlePendingTask(board, made, 50).tasks.map(({ id }) => id)).toEqual([50, 11, 12, 13, 14])
    // A reload already has the task: only the pending card goes.
    const reloaded = withPendingTask({ ...board, tasks: [task(50, 1, 'todo'), ...board.tasks] }, made)
    expect(settlePendingTask(reloaded, made, 50).tasks.map(({ id }) => id)).toEqual([50, 11, 12, 13, 14])
  })
})

describe('withoutTasks', () => {
  it('drops the tasks and keeps the rest of the board', () => {
    const next = withoutTasks(board, new Set([11, 13]))
    expect(next.tasks.map(({ id }) => id)).toEqual([12, 14])
    expect(next.items).toBe(board.items)
  })
})

const sprint = (id: string, timeFrame?: Iteration['attributes']['timeFrame']): Iteration => ({ id, name: id, path: id, attributes: { timeFrame } })

describe('pickableSprints', () => {
  const sprints = [
    sprint('p1', 'past'),
    sprint('p2', 'past'),
    sprint('p3', 'past'),
    sprint('p4', 'past'),
    sprint('p5', 'past'),
    sprint('c', 'current'),
    sprint('f1', 'future'),
    sprint('f2', 'future'),
  ]
  const ids = (list: Iteration[]) => list.map((iteration) => iteration.id)

  it('keeps the last three past sprints, the current one and the future ones', () => {
    expect(ids(pickableSprints(sprints))).toEqual(['p3', 'p4', 'p5', 'c', 'f1', 'f2'])
  })

  it('keeps an older sprint while it is the picked one', () => {
    expect(ids(pickableSprints(sprints, 'p1'))).toEqual(['p1', 'p3', 'p4', 'p5', 'c', 'f1', 'f2'])
  })

  it('keeps every past sprint when there are few, and sprints without a time frame', () => {
    expect(ids(pickableSprints([sprint('p1', 'past'), sprint('x'), sprint('c', 'current')]))).toEqual(['p1', 'x', 'c'])
  })
})

describe('defaultSprint', () => {

  it('opens on the current sprint, else the next, else the last', () => {
    expect(defaultSprint([sprint('a', 'past'), sprint('b', 'current'), sprint('c', 'future')])?.id).toBe('b')
    expect(defaultSprint([sprint('a', 'past'), sprint('c', 'future'), sprint('d', 'future')])?.id).toBe('c')
    expect(defaultSprint([sprint('a', 'past'), sprint('b', 'past')])?.id).toBe('b')
    expect(defaultSprint([])).toBeUndefined()
  })
})

describe('a sprint in the address', () => {
  const named = (id: string, name: string): Iteration => ({ ...sprint(id), name })
  const sprints = [named('a', 'Sprint 1'), named('b', 'Sprint 2'), named('c', 'Sprint 2')]

  it('is its name, or its id when another sprint has that name', () => {
    expect(sprints.map(({ id }) => addressOfSprint(sprints, id))).toEqual(['Sprint 1', 'b', 'c'])
  })

  it('opens the sprint it was written for', () => {
    for (const { id } of sprints) expect(sprintFromAddress(sprints, addressOfSprint(sprints, id))?.id).toBe(id)
  })

  it('opens none for a shared name, an unknown name or nothing', () => {
    for (const address of ['Sprint 2', 'Sprint 3', undefined]) expect(sprintFromAddress(sprints, address)).toBeUndefined()
  })
})

describe('applyBoardEdit', () => {
  const taskOf = (next: Board, id: number) => next.tasks.find((t) => t.id === id)

  it('moves a task that changes state to the first column mapped to it', () => {
    const next = applyBoardEdit(board, 11, { field: 'System.State', value: 'In Progress' })
    expect(taskOf(next, 11)).toMatchObject({ state: 'In Progress', column: 'doing' })
    expect(taskOf(next, 12)).toBe(board.tasks[1])
  })

  it('changes a backlog item without touching the tasks', () => {
    const next = applyBoardEdit(board, 1, { field: 'System.State', value: 'Done' })
    expect(next.items[0].state).toBe('Done')
    expect(next.tasks).toEqual(board.tasks)
  })

  it('sets and clears the assignee, keeping only the identity', () => {
    const photo = { ...ruben, imageUrl: 'x' }
    expect(taskOf(applyBoardEdit(board, 11, { field: 'System.AssignedTo', value: photo }), 11)?.assignedTo).toEqual(photo)
    expect(taskOf(applyBoardEdit(board, 11, { field: 'System.AssignedTo', value: undefined }), 11)?.assignedTo).toBeUndefined()
  })

  it('sets the effort of an item and the remaining work of a task', () => {
    expect(applyBoardEdit(board, 1, { field: board.effortField, value: 5 }).items[0].effort).toBe(5)
    expect(taskOf(applyBoardEdit(board, 11, { field: remainingWorkField, value: undefined }), 11)?.remaining).toBeUndefined()
    expect(taskOf(applyBoardEdit(board, 14, { field: remainingWorkField, value: 1.5 }), 14)?.remaining).toBe(1.5)
  })
})

describe('asNode', () => {
  it('checks the value the card showed before writing', () => {
    const [change] = changesFor([asNode(board.tasks[0], board.effortField)], 'System.AssignedTo', () => ruben)
    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'Visser, Lotte <Lotte.Visser@example.com>' },
      { op: 'add', path: '/fields/System.AssignedTo', value: 'ruben.bakker@example.com' },
    ])
  })

  it('leaves out a change to the value the card already has', () => {
    expect(changesFor([asNode(board.items[0], board.effortField)], board.effortField, () => 8)).toEqual([])
  })

  it('clears remaining work without a test when it was empty', () => {
    const [change] = changesFor([asNode(board.tasks[3], board.effortField)], remainingWorkField, () => 4)
    expect(bulkPatch(change)).toEqual([{ op: 'add', path: `/fields/${remainingWorkField}`, value: 4 }])
  })
})

describe('toDialogItem', () => {
  it('gives the dialog the card with the assignee by name', () => {
    expect(toDialogItem(board.tasks[0])).toEqual({
      id: 11,
      title: 'do',
      type: 'Task',
      state: 'To Do',
      assignedTo: 'Visser, Lotte',
      order: undefined,
      parent: 1,
      fields: {},
    })
  })
})

describe('assignablePeople', () => {
  it('lists the backlog\'s and the board\'s people once each, by first name', () => {
    const anna: Person = { displayName: 'Jansen, Anna', uniqueName: 'anna@example.com' }
    const tree = [{ id: 1, title: 'x', type: 'Epic', state: 'New', fields: { 'System.AssignedTo': anna }, children: [] }]
    expect(assignablePeople(board, tree)).toEqual([anna, lotte, ruben])
  })
})

describe('canDropInCell', () => {
  const drag = { kind: taskDragKind, id: 11, rowKey: 'b:1', column: 'todo' } as const

  it('takes another column of the same row', () => {
    expect(canDropInCell(drag, { rowKey: 'b:1', column: 'doing' })).toBe(true)
  })

  it('refuses the column the card is in, and any other row', () => {
    expect(canDropInCell(drag, { rowKey: 'b:1', column: 'todo' })).toBe(false)
    expect(canDropInCell(drag, { rowKey: 'b:2', column: 'doing' })).toBe(false)
    expect(canDropInCell(drag, { rowKey: 'b:', column: 'doing' })).toBe(false)
  })
})

describe('applyColumnMove', () => {
  it('puts the task in the column with the state the column stands for', () => {
    const moved = applyColumnMove(board, 11, 'review')
    expect(moved.tasks.find((t) => t.id === 11)).toMatchObject({ column: 'review', state: 'In Progress' })
  })

  it('leaves the state alone when the column has none for the type', () => {
    const bug = { ...board, tasks: [task(21, 1, 'todo', { type: 'Bug', state: 'New' })] }
    expect(applyColumnMove(bug, 21, 'done').tasks[0]).toMatchObject({ column: 'done', state: 'New' })
  })

  it('leaves the other tasks and the items as they were', () => {
    const moved = applyColumnMove(board, 11, 'done')
    expect(moved.tasks.filter((t) => t.id !== 11)).toEqual(board.tasks.filter((t) => t.id !== 11))
    expect(moved.items).toBe(board.items)
  })

  it('changes nothing for a column that is gone', () => {
    expect(applyColumnMove(board, 11, 'gone')).toBe(board)
  })
})

describe('canDropOnCard', () => {
  const drag = { kind: taskDragKind, id: 11, rowKey: 'b:1', column: 'todo' } as const

  it('takes another card of the same row, in any column', () => {
    expect(canDropOnCard(drag, { rowKey: 'b:1', id: 15 })).toBe(true)
    expect(canDropOnCard(drag, { rowKey: 'b:1', id: 12 })).toBe(true)
  })

  it('refuses the card itself and cards of other rows', () => {
    expect(canDropOnCard(drag, { rowKey: 'b:1', id: 11 })).toBe(false)
    expect(canDropOnCard(drag, { rowKey: 'b:2', id: 21 })).toBe(false)
  })

  it('refuses the Unparented row, whose tasks have no parent in common', () => {
    expect(canDropOnCard({ ...drag, id: 14, rowKey: 'b:' }, { rowKey: 'b:', id: 16 })).toBe(false)
  })
})

describe('isCardDrop', () => {
  it('tells a card from a cell', () => {
    expect(isCardDrop({ rowKey: 'b:1', column: 'todo', id: 11, edge: 'top' })).toBe(true)
    expect(isCardDrop({ rowKey: 'b:1', column: 'todo' })).toBe(false)
  })
})

describe('taskPlace', () => {
  it('places a card of the same cell between its new neighbours', () => {
    expect(taskPlace([1, 2, 3, 4], 1, 3, 'bottom')).toEqual({ previousId: 3, nextId: 4 })
    expect(taskPlace([1, 2, 3, 4], 4, 2, 'top')).toEqual({ previousId: 1, nextId: 2 })
  })

  it('uses 0 at either end of the cell', () => {
    expect(taskPlace([1, 2, 3], 3, 1, 'top')).toEqual({ previousId: 0, nextId: 1 })
    expect(taskPlace([1, 2, 3], 1, 3, 'bottom')).toEqual({ previousId: 3, nextId: 0 })
  })

  it('places a card from another cell next to the target', () => {
    expect(taskPlace([1, 2], 9, 1, 'bottom')).toEqual({ previousId: 1, nextId: 2 })
    expect(taskPlace([1], 9, 1, 'top')).toEqual({ previousId: 0, nextId: 1 })
  })

  it('gives nothing when the card would stay where it is', () => {
    expect(taskPlace([1, 2, 3], 2, 1, 'bottom')).toBeUndefined()
    expect(taskPlace([1, 2, 3], 2, 3, 'top')).toBeUndefined()
  })

  it('gives nothing for a target that is not in the cell', () => {
    expect(taskPlace([1, 2], 1, 7, 'top')).toBeUndefined()
  })
})

describe('applyTaskMove', () => {
  const ids = (b: Board) => b.tasks.map((t) => t.id)

  it('reorders within a cell', () => {
    const moved = applyTaskMove(board, 14, 'todo', { previousId: 0, nextId: 11 })
    expect(ids(moved)).toEqual([14, 11, 12, 13])
  })

  it('puts the task after the previous one', () => {
    expect(ids(applyTaskMove(board, 11, 'todo', { previousId: 14, nextId: 0 }))).toEqual([12, 13, 14, 11])
  })

  it('changes the column and the place together', () => {
    const moved = applyTaskMove(board, 11, 'done', { previousId: 0, nextId: 12 })
    expect(ids(moved)).toEqual([11, 12, 13, 14])
    expect(moved.tasks[0]).toMatchObject({ column: 'done', state: 'Done' })
    const later = applyTaskMove(board, 11, 'done', { previousId: 12, nextId: 0 })
    expect(ids(later)).toEqual([12, 11, 13, 14])
  })

  it('only changes the column without a place, as applyColumnMove does', () => {
    expect(applyTaskMove(board, 11, 'done')).toEqual(applyColumnMove(board, 11, 'done'))
  })

  it('changes nothing for a column that is gone', () => {
    expect(applyTaskMove(board, 11, 'gone', { previousId: 0, nextId: 12 })).toBe(board)
  })
})

describe('stateForColumn', () => {
  it("gives the column's state for the task's type", () => {
    expect(stateForColumn({ type: 'Task', state: 'In Progress' }, columns[3])).toBe('Done')
  })

  it("keeps the task's state when the column has none for its type", () => {
    expect(stateForColumn({ type: 'Bug', state: 'New' }, columns[1])).toBe('New')
  })
})
