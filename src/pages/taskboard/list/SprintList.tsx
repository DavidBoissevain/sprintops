import { useMemo, type RefObject } from 'react'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { Backlog } from '../../backlog/Backlog.tsx'
import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import type { DeletedItem } from '../../backlog/delete/delete-items.ts'
import type { ItemChange } from '../../backlog/edit/bulk-edits.ts'
import { emptyFilter } from '../../backlog/filter/backlog-filter.ts'
import type { BacklogMove } from '../../backlog/move/backlog-move.ts'
import type { ColumnSettings } from '../../backlog/table/backlog-columns.ts'
import { remainingWorkField, type Board, type BoardItem, type Row } from '../taskboard-logic.ts'
import { groupId, listLevels, listTree, rowKeyOf } from './sprint-list.ts'

const noChildTypes: Record<string, string> = {}
const noAdd = () => undefined

interface SprintListProps {
  board: Board
  // The board's rows for the picked person, which the list shows as a tree.
  rows: Row[]
  // The unfolded rows, by the key the board uses (`rowKeyOf`). Kept apart from the
  // board's folds: the list starts with every row folded, the board with every row open.
  unfolded: ReadonlySet<string>
  onUnfoldedChange: (unfolded: Set<string>) => void
  settings: ColumnSettings
  onSettingsChange: (settings: ColumnSettings) => void
  // While a person is picked, some rows are hidden, so a drop's neighbours would be wrong.
  dragDisabled: boolean
  scrollContainer: RefObject<HTMLElement | null>
  client: AzureDevOpsClient
  onMove: (move: BacklogMove) => void
  onEdit: (changes: ItemChange[]) => void
  onDelete: (items: DeletedItem[]) => void
  onOpen: (item: BoardItem) => void
}

// A sprint's backlog items with their tasks under them, in backlog order, as a table
// built on the backlog's. Dragging an item orders it among the sprint's items, which
// sets its backlog priority; a task orders under its item or moves to another one.
// Rows select, right-click and delete as on the backlog, and Ctrl+Z undoes.
export function SprintList({
  board,
  rows,
  unfolded,
  onUnfoldedChange,
  settings,
  onSettingsChange,
  dragDisabled,
  scrollContainer,
  client,
  onMove,
  onEdit,
  onDelete,
  onOpen,
}: SprintListProps) {
  const tree = useMemo(() => listTree(rows, board), [rows, board])
  // Stable while the types are, since every row sets up its drag with it.
  const levelOf = useMemo(() => listLevels(board.itemTypes, board.taskTypes), [board.itemTypes, board.taskTypes])
  const expanded = useMemo(() => new Set(tree.flatMap((node) => (unfolded.has(rowKeyOf(node.id)) ? [node.id] : []))), [tree, unfolded])
  // A backlog item's real parent, which the list leaves out (see `listTree`), so an undone delete links it back.
  const parents = useMemo(() => new Map(board.items.map((item) => [item.id, item.parent])), [board.items])

  function changeExpanded(next: Set<number>) {
    const keys = new Set(unfolded)
    for (const node of tree) {
      if (next.has(node.id)) keys.add(rowKeyOf(node.id))
      else keys.delete(rowKeyOf(node.id))
    }
    onUnfoldedChange(keys)
  }

  function open(node: BacklogNode) {
    const item = board.items.find(({ id }) => id === node.id) ?? board.tasks.find(({ id }) => id === node.id)
    if (item) onOpen(item)
  }

  // The right-click menu edits tasks' remaining work and backlog items' effort, as the
  // item dialog does; a mix of both gets neither.
  const effortLabel = board.listColumns.find((column) => column.id === 'effort')?.label
  const hasRemaining = board.listColumns.some((column) => column.field === remainingWorkField)
  function effortFor(selected: BacklogNode[]) {
    const tasks = selected.filter((node) => board.taskTypes.includes(node.type)).length
    if (hasRemaining && tasks === selected.length) return { field: remainingWorkField, label: 'Remaining work' }
    if (effortLabel && tasks === 0) return { field: board.effortField, label: effortLabel }
    return undefined
  }

  return (
    <Backlog
      tree={tree}
      levelOf={levelOf}
      childTypes={noChildTypes}
      effortField={board.effortField}
      columns={board.listColumns}
      settings={settings}
      filter={emptyFilter}
      scrollContainer={scrollContainer}
      client={client}
      onSettingsChange={onSettingsChange}
      onMove={onMove}
      onEdit={onEdit}
      onDelete={(items) => onDelete(items.map((item) => (parents.has(item.id) ? { ...item, parent: parents.get(item.id) } : item)))}
      onOpen={open}
      onAdd={noAdd}
      ariaLabel="Sprint list"
      expanded={expanded}
      onExpandedChange={changeExpanded}
      dragDisabled={dragDisabled}
      groupId={groupId}
      effortFor={effortFor}
    />
  )
}
