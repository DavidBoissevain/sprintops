import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import { inverseMoves, type BacklogMove, type LevelOf, type UndoMove } from '../../backlog/move/backlog-move.ts'
import { columnCatalogue, columnStore, type Column } from '../../backlog/table/backlog-columns.ts'
import { asNode, buildRows, everyone, remainingWorkField, unparentedKey, type Board, type BoardItem, type Row } from '../taskboard-logic.ts'

// The Unparented group's row. Azure DevOps ids start at 1, and a task still being
// made has an id below 0, so 0 is never a work item.
export const groupId = 0
const groupTitle = 'Unparented'

// The list's columns: the backlog's, without "Sum of effort" (tasks have no effort),
// and with Remaining work after Effort. On a backlog item it is the total of its tasks.
export function listCatalogue(effortField: string): Column[] {
  const catalogue = columnCatalogue(effortField).filter((column) => column.id !== 'sumEffort')
  const remaining: Column = { id: 'remainingWork', label: 'Remaining work', field: remainingWorkField, kind: 'number', width: 7.5, rollup: 'sum' }
  const at = catalogue.findIndex((column) => column.id === 'effort') + 1
  return [...catalogue.slice(0, at), remaining, ...catalogue.slice(at)]
}

// Kept in this browser for all teams, apart from the backlog's.
export const listColumnStore = columnStore(
  'sprintops.sprint-list-columns',
  listCatalogue('').map((column) => column.id),
  ['state', 'assignedTo', 'remainingWork', 'effort'],
)

// The key the board and the list both use for a row's fold: `b:<id>`, or Unparented's.
export const rowKeyOf = (id: number) => (id === groupId ? unparentedKey : `b:${id}`)

// The list as a tree: the board's rows (`buildRows`, so the Person filter and the
// order are the board's), each backlog item with its tasks, and Unparented last.
// Items are only ordered here, never moved under another parent, so they sit at the
// top level without their parent: a move then orders them among the sprint's items.
// The board keeps their real parent.
export function listTree(rows: Row[], board: Board): BacklogNode[] {
  const node = (item: BoardItem, children: BacklogNode[] = []): BacklogNode => ({ ...asNode(item, board.effortField), children })
  return rows.map((row) => {
    const tasks = row.tasks.map((task) => node(task))
    if (row.item) return { ...node(row.item, tasks), parent: undefined }
    return { id: groupId, title: groupTitle, type: groupTitle, state: '', fields: {}, children: tasks }
  })
}

// Backlog items are the top level, of whatever type (a Bug next to a Product Backlog
// Item), and tasks the level below. Anything else, such as the Unparented group,
// gets NaN, a level that equals none, so it never moves or takes a drop.
export function listLevels(itemTypes: string[], taskTypes: string[]): LevelOf {
  const items = new Set(itemTypes)
  const tasks = new Set(taskTypes)
  return (type) => (items.has(type) ? 0 : tasks.has(type) ? 1 : Number.NaN)
}

// The board once the move is saved: the moved items or tasks in their new place in
// backlog order, between `previousId` and `nextId`, and moved tasks under their new
// parent. The board and the list both draw from this order, so the move shows at once.
export function applyListMove(board: Board, move: BacklogMove): Board {
  const ids = new Set(move.items.map(({ id }) => id))

  function place<T extends BoardItem>(list: T[], update: (entry: T) => T) {
    const byId = new Map(list.map((entry) => [entry.id, entry]))
    // In the move's order, which is the order Azure DevOps puts them in.
    const moved = move.items.flatMap(({ id }) => {
      const entry = byId.get(id)
      return entry ? [update(entry)] : []
    })
    if (moved.length === 0) return list
    const rest = list.filter((entry) => !ids.has(entry.id))
    const after = rest.findIndex(({ id }) => id === move.previousId)
    const before = rest.findIndex(({ id }) => id === move.nextId)
    const at = after >= 0 ? after + 1 : before >= 0 ? before : rest.length
    return [...rest.slice(0, at), ...moved, ...rest.slice(at)]
  }

  const parentOf = (task: BoardItem) => move.toParent ?? (move.detach ? undefined : task.parent)
  return {
    ...board,
    items: place(board.items, (item) => item),
    tasks: place(board.tasks, (task) => ({ ...task, parent: parentOf(task) })),
  }
}

// The moves that put a list move back, worked out from the board before it. Tasks
// that came from Unparented go back under their own parent, at the end: the tasks
// around them in the group have other parents, so there is no place among them.
export function listUndoMoves(board: Board, move: BacklogMove): UndoMove[] {
  const tree = listTree(buildRows(board, everyone), board)
  return inverseMoves(tree, move, listLevels(board.itemTypes, board.taskTypes)).map((undo) =>
    undo.treeParent === groupId ? { ...undo, move: { ...undo.move, previousId: 0, nextId: 0 } } : undo,
  )
}
