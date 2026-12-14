import type { DragRow } from '../move/backlog-move.ts'
import { descendantIds, type BacklogRow } from '../backlog-tree.ts'

// Selected rows, for dragging several items at once and editing them from the right-click menu.
// `anchor` is the row a Shift+click range starts from: the last row clicked without Shift.
export interface Selection {
  ids: ReadonlySet<number>
  anchor?: number
}

// `only` is a plain click, `toggle` is Ctrl+click, `range` is Shift+click.
export type SelectMode = 'only' | 'toggle' | 'range'

export const emptySelection: Selection = { ids: new Set() }

// `visibleIds` are the rows on screen, top to bottom. A range only covers
// those, so children inside a collapsed row are left out.
export function selectRow(selection: Selection, visibleIds: number[], id: number, mode: SelectMode): Selection {
  if (mode === 'toggle') {
    const ids = new Set(selection.ids)
    if (!ids.delete(id)) ids.add(id)
    return { ids, anchor: id }
  }

  const from = selection.anchor === undefined ? -1 : visibleIds.indexOf(selection.anchor)
  const to = visibleIds.indexOf(id)
  if (mode === 'only' || from === -1 || to === -1) return { ids: new Set([id]), anchor: id }

  const range = visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1)
  return { ids: new Set(range), anchor: selection.anchor }
}

// A right-click on a selected row keeps the selection, so the menu edits all of it.
// Any other row becomes the selection on its own, as when dragging it.
export function contextSelection(selection: Selection, id: number): Selection {
  return selection.ids.has(id) ? selection : { ids: new Set([id]), anchor: id }
}

// The rows a drag from `grabbedId` moves, top to bottom. An unselected row moves alone.
// A selected row moves the selection's highest level, with everything under it.
// Selected rows lower down must sit inside those, or the drag is refused (undefined).
// `rows` are the visible rows, so a selection hidden by collapsing is left out.
export function dragSelection(rows: BacklogRow[], types: string[], selection: Selection, grabbedId: number): DragRow[] | undefined {
  const ids = selection.ids.has(grabbedId) ? selection.ids : new Set([grabbedId])
  const selected = rows.filter(({ node }) => ids.has(node.id))
  if (selected.length === 0) return undefined

  const level = (row: BacklogRow) => types.indexOf(row.node.type)
  const topLevel = Math.min(...selected.map(level))
  const top = selected.filter((row) => level(row) === topLevel)
  const moving = new Set(top.flatMap(({ node }) => [node.id, ...descendantIds(node)]))
  if (selected.some(({ node }) => !moving.has(node.id))) return undefined

  return top.map(({ node, depth }) => ({ id: node.id, type: node.type, parent: node.parent, depth }))
}

// Rows hidden by collapsing or filtering are deselected, and don't come back selected.
export function keepVisible(selection: Selection, visibleIds: number[]): Selection {
  const visible = new Set(visibleIds)
  const ids = [...selection.ids].filter((id) => visible.has(id))
  const anchor = selection.anchor !== undefined && visible.has(selection.anchor) ? selection.anchor : undefined
  if (ids.length === selection.ids.size && anchor === selection.anchor) return selection
  return { ids: new Set(ids), anchor }
}
