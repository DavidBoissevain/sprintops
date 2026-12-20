import type { Selection } from '../../../lib/row-selection.ts'
import type { DragRow, LevelOf } from '../move/backlog-move.ts'
import { descendantIds, type BacklogRow } from '../backlog-tree.ts'

// The rows a drag from `grabbedId` moves, top to bottom. An unselected row moves alone.
// A selected row moves the selection's highest level, with everything under it.
// Selected rows lower down must sit inside those, or the drag is refused (undefined).
// `rows` are the visible rows, so a selection hidden by collapsing is left out.
export function dragSelection(rows: BacklogRow[], levelOf: LevelOf, selection: Selection<number>, grabbedId: number): DragRow[] | undefined {
  const ids = selection.ids.has(grabbedId) ? selection.ids : new Set([grabbedId])
  const selected = rows.filter(({ node }) => ids.has(node.id))
  if (selected.length === 0) return undefined

  const level = (row: BacklogRow) => levelOf(row.node.type)
  const topLevel = Math.min(...selected.map(level))
  const top = selected.filter((row) => level(row) === topLevel)
  const moving = new Set(top.flatMap(({ node }) => [node.id, ...descendantIds(node)]))
  if (selected.some(({ node }) => !moving.has(node.id))) return undefined

  return top.map(({ node, depth }) => ({ id: node.id, type: node.type, parent: node.parent, depth }))
}
