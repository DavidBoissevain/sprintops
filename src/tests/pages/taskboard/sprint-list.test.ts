import { describe, expect, it } from 'vitest'
import { dropKind, resolveMove, type BacklogMove, type DragRow } from '../../../pages/backlog/move/backlog-move.ts'
import {
  applyListMove,
  groupId,
  listCatalogue,
  listLevels,
  listTree,
  listUndoMoves,
  rowKeyOf,
} from '../../../pages/taskboard/list/sprint-list.ts'
import { buildRows, everyone, personKey, unparentedKey, type Board, type BoardItem, type BoardTask, type Person } from '../../../pages/taskboard/taskboard-logic.ts'

const lotte: Person = { displayName: 'Visser, Lotte', uniqueName: 'Lotte.Visser@example.com' }

const item = (id: number, extra: Partial<BoardItem> = {}): BoardItem => ({
  id,
  title: `Item ${id}`,
  type: 'Product Backlog Item',
  state: 'Committed',
  areaPath: 'Fabrikam\\Data',
  iterationPath: 'Fabrikam\\Sprint 10',
  ...extra,
})

const task = (id: number, parent: number | undefined, extra: Partial<BoardTask> = {}): BoardTask => ({
  ...item(id, { type: 'Task', state: 'To Do', parent }),
  column: 'todo',
  ...extra,
})

// Items 1 and 3 sit under Feature 100, Bug 2 under Feature 200. Item 1 has tasks 11
// and 12, Bug 2 has task 21, item 3 has none. Task 91's parent is outside the sprint,
// and task 92 has no parent at all.
const board: Board = {
  columns: [{ id: 'todo', name: 'To Do', order: 0, mappings: [{ workItemType: 'Task', state: 'To Do' }] }],
  items: [item(1, { parent: 100, effort: 8 }), item(2, { type: 'Bug', parent: 200 }), item(3, { parent: 100 })],
  tasks: [task(11, 1, { assignedTo: lotte, remaining: 3 }), task(12, 1), task(21, 2, { assignedTo: lotte }), task(91, 999), task(92, undefined)],
  taskType: 'Task',
  customized: true,
  effortField: 'Microsoft.VSTS.Scheduling.Effort',
  itemTypes: ['Product Backlog Item', 'Bug'],
  taskTypes: ['Task'],
  listColumns: [],
  stateCategories: {},
}

const treeOf = (from: Board, person = everyone) => listTree(buildRows(from, person), from)
const shape = (from: Board) => treeOf(from).map((node) => [node.id, node.children.map(({ id }) => id)])
const levels = listLevels(board.itemTypes, board.taskTypes)
const row = (id: number, type: string, depth: number, parent?: number, fixed?: boolean): DragRow => ({ id, type, depth, parent, fixed })

describe('listTree', () => {
  it('puts each item with its tasks in backlog order, and Unparented last', () => {
    expect(shape(board)).toEqual([
      [1, [11, 12]],
      [2, [21]],
      [3, []],
      [groupId, [91, 92]],
    ])
  })

  it('leaves out the items’ own parents, keeps the tasks’, and carries the board’s fields', () => {
    const [first, , , group] = treeOf(board)
    expect(first.parent).toBeUndefined()
    expect(first.fields['Microsoft.VSTS.Scheduling.Effort']).toBe(8)
    expect(first.children[0]).toMatchObject({ parent: 1, fields: { 'Microsoft.VSTS.Scheduling.RemainingWork': 3, 'System.AssignedTo': lotte } })
    expect(group).toMatchObject({ title: 'Unparented', children: [{ id: 91, parent: 999 }, { id: 92, parent: undefined }] })
  })

  it('shows only the picked person’s tasks and their items', () => {
    expect(treeOf(board, personKey(lotte)).map((node) => [node.id, node.children.map(({ id }) => id)])).toEqual([
      [1, [11]],
      [2, [21]],
    ])
  })
})

describe('rowKeyOf', () => {
  it('uses the board’s keys, so a fold shows on both', () => {
    expect(rowKeyOf(1)).toBe('b:1')
    expect(rowKeyOf(groupId)).toBe(unparentedKey)
  })
})

describe('listLevels', () => {
  it('puts every backlog item type on the top level and tasks below', () => {
    expect([levels('Product Backlog Item'), levels('Bug'), levels('Task')]).toEqual([0, 0, 1])
    expect(levels('Unparented')).toBeNaN()
  })

  it('orders a Bug among the backlog items', () => {
    expect(dropKind([row(2, 'Bug', 0)], row(1, 'Product Backlog Item', 0), levels)).toBe('edge')
    expect(resolveMove(treeOf(board), [2], 1, 'above', levels)).toEqual({
      items: [{ id: 2, fromParent: undefined }],
      toParent: undefined,
      previousId: 0,
      nextId: 1,
    })
  })

  it('moves a task into another item, or next to a task of another item', () => {
    expect(dropKind([row(11, 'Task', 1, 1)], row(3, 'Product Backlog Item', 0), levels)).toBe('inside')
    expect(dropKind([row(11, 'Task', 1, 1)], row(21, 'Task', 1, 2), levels)).toBe('edge')
  })

  it('takes nothing into or around the Unparented group', () => {
    expect(dropKind([row(1, 'Product Backlog Item', 0)], row(groupId, 'Unparented', 0), levels)).toBeUndefined()
    expect(dropKind([row(11, 'Task', 1, 1)], row(groupId, 'Unparented', 0), levels)).toBeUndefined()
    expect(dropKind([row(11, 'Task', 1, 1)], row(91, 'Task', 1, 999, true), levels)).toBeUndefined()
  })
})

describe('listCatalogue', () => {
  it('adds Remaining work after Effort and leaves out Sum of effort', () => {
    const ids = listCatalogue('Effort').map((column) => column.id)
    expect(ids.slice(2, 4)).toEqual(['effort', 'remainingWork'])
    expect(ids).not.toContain('sumEffort')
  })
})

describe('applyListMove', () => {
  it('orders a backlog item among the sprint’s items and keeps its own parent', () => {
    const move = resolveMove(treeOf(board), [2], 1, 'above', levels) as BacklogMove
    const moved = applyListMove(board, move)
    expect(moved.items.map(({ id, parent }) => [id, parent])).toEqual([
      [2, 200],
      [1, 100],
      [3, 100],
    ])
  })

  it('orders a task under its own item', () => {
    const move = resolveMove(treeOf(board), [12], 11, 'above', levels) as BacklogMove
    expect(shape(applyListMove(board, move))[0]).toEqual([1, [12, 11]])
  })

  it('moves a task to another item', () => {
    const move = resolveMove(treeOf(board), [11], 3, 'inside', levels) as BacklogMove
    expect(move).toMatchObject({ items: [{ id: 11, fromParent: 1 }], toParent: 3 })
    expect(shape(applyListMove(board, move)).slice(0, 3)).toEqual([
      [1, [12]],
      [2, [21]],
      [3, [11]],
    ])
  })

  it('gives an unparented task a parent, after the item’s last task', () => {
    const move = resolveMove(treeOf(board), [91], 1, 'inside', levels) as BacklogMove
    expect(move).toMatchObject({ items: [{ id: 91, fromParent: 999 }], toParent: 1, previousId: 12, nextId: 0 })
    expect(shape(applyListMove(board, move))[0]).toEqual([1, [11, 12, 91]])
  })
})

describe('listUndoMoves', () => {
  const undone = (move: BacklogMove) => listUndoMoves(board, move).reduce((next, { move: back }) => applyListMove(next, back), applyListMove(board, move))

  it('puts a backlog item back between its old neighbours, with no parent', () => {
    const move = resolveMove(treeOf(board), [2], 1, 'above', levels) as BacklogMove
    expect(listUndoMoves(board, move)).toEqual([
      { move: { items: [{ id: 2, fromParent: undefined }], toParent: undefined, previousId: 1, nextId: 3 }, treeParent: undefined },
    ])
    expect(undone(move).items.map(({ id }) => id)).toEqual([1, 2, 3])
  })

  it('puts a task back under its item', () => {
    const move = resolveMove(treeOf(board), [11], 3, 'inside', levels) as BacklogMove
    expect(shape(undone(move))).toEqual(shape(board))
  })

  it('links an unparented task back to its own parent, at the end', () => {
    const move = resolveMove(treeOf(board), [91], 1, 'inside', levels) as BacklogMove
    expect(listUndoMoves(board, move)).toEqual([
      { move: { items: [{ id: 91, fromParent: 1 }], toParent: 999, previousId: 0, nextId: 0 }, treeParent: groupId },
    ])
    expect(undone(move).tasks.find(({ id }) => id === 91)?.parent).toBe(999)
  })

  it('removes the link again from a task that had no parent', () => {
    const move = resolveMove(treeOf(board), [92], 3, 'inside', levels) as BacklogMove
    const [back] = listUndoMoves(board, move)
    expect(back.move).toMatchObject({ items: [{ id: 92, fromParent: 3 }], toParent: undefined, detach: true })
    expect(undone(move).tasks.find(({ id }) => id === 92)?.parent).toBeUndefined()
  })
})
