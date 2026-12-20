import type { BacklogNode } from '../backlog-tree.ts'

export interface DragRow {
  id: number
  type: string
  parent?: number
  depth: number
  // Takes no drop above or below it, such as a task in the sprint list's
  // Unparented group, which has no parent to be ordered under.
  fixed?: boolean
}

export type DropPosition = 'above' | 'below' | 'inside'

// A type's level in a tree: rows of one level reorder among each other, and a row
// one level up takes them inside. The backlog gives each type its own level (D63);
// the sprint list puts every backlog item type on one level and the tasks below.
export type LevelOf = (type: string) => number

// The backlog's levels: the types from the top level down.
export const levelsOf = (types: string[]): LevelOf => (type) => types.indexOf(type)

// Several items move as one block, in the order given, so they all share a level.
export interface BacklogMove {
  items: { id: number; fromParent?: number }[]
  toParent?: number
  // Azure DevOps reads 0 as the start or end of the list.
  previousId: number
  nextId: number
  // Only for an undo: without `toParent`, remove the items' parent link.
  detach?: boolean
}

// A move that puts items back. `treeParent` is the row they return under,
// which differs from `toParent` when their real parent is closed.
export interface UndoMove {
  move: BacklogMove
  treeParent?: number
}

// A same-level row takes a line above or below it, and a row one level up takes
// the items inside. This also rules out dropping an item inside itself.
// Orphans have no parent to order within, so only Epics reorder at the top level.
// `sources` are the dragged rows, all of one level.
export function dropKind(sources: DragRow[], target: DragRow, levelOf: LevelOf) {
  const [first] = sources
  if (!first || sources.some(({ id }) => id === target.id)) return undefined

  const level = levelOf(first.type)
  const targetLevel = levelOf(target.type)

  if (targetLevel === level) return !target.fixed && (level === 0 || target.depth > 0) ? 'edge' : undefined
  return targetLevel === level - 1 && sources.some(({ parent }) => parent !== target.id) ? 'inside' : undefined
}

export function locate(nodes: BacklogNode[], id: number, parent?: BacklogNode): { node: BacklogNode; siblings: BacklogNode[]; parent?: BacklogNode } | undefined {
  for (const node of nodes) {
    if (node.id === id) return { node, siblings: nodes, parent }
    const found = locate(node.children, id, node)
    if (found) return found
  }
  return undefined
}

// `ids` are the moved items in list order. Returns nothing when the drop would leave them where they are.
export function resolveMove(tree: BacklogNode[], ids: number[], targetId: number, position: DropPosition, levelOf: LevelOf) {
  const moved = ids.map((id) => locate(tree, id))
  const target = locate(tree, targetId)
  const [first] = moved
  if (!first || !target || moved.some((found) => !found)) return undefined

  const movedIds = new Set(ids)
  const toParent = position === 'inside' ? target.node : target.parent
  const level = levelOf(first.node.type)
  const siblings = (position === 'inside' ? target.node.children : target.siblings).filter(({ type }) => levelOf(type) === level)
  const others = siblings.filter((node) => !movedIds.has(node.id))

  let insertAt = others.length
  if (position !== 'inside') {
    const targetIndex = others.findIndex((node) => node.id === targetId)
    if (targetIndex === -1) return undefined
    insertAt = position === 'above' ? targetIndex : targetIndex + 1
  }

  const previous = others[insertAt - 1]
  const next = others[insertAt]

  const after = [...others.slice(0, insertAt).map(({ id }) => id), ...ids, ...others.slice(insertAt).map(({ id }) => id)]
  const sameParent = moved.every((found) => found?.parent?.id === toParent?.id)
  const unmoved = sameParent && after.length === siblings.length && after.every((id, index) => siblings[index]?.id === id)
  if (unmoved) return undefined

  const move: BacklogMove = {
    items: moved.flatMap((found) => (found ? [{ id: found.node.id, fromParent: found.node.parent }] : [])),
    toParent: toParent?.id,
    previousId: previous?.id ?? 0,
    nextId: next?.id ?? 0,
  }
  return move
}

function without(nodes: BacklogNode[], ids: ReadonlySet<number>): BacklogNode[] {
  return nodes.filter((node) => !ids.has(node.id)).map((node) => ({ ...node, children: without(node.children, ids) }))
}

function placed(nodes: BacklogNode[], moved: BacklogNode[], { previousId, nextId }: BacklogMove) {
  const previousIndex = nodes.findIndex(({ id }) => id === previousId)
  const nextIndex = nodes.findIndex(({ id }) => id === nextId)
  const insertAt = previousIndex >= 0 ? previousIndex + 1 : nextIndex >= 0 ? nextIndex : nodes.length
  return [...nodes.slice(0, insertAt), ...moved, ...nodes.slice(insertAt)]
}

// The tree as it should look once the move has been saved.
export function applyMove(tree: BacklogNode[], move: BacklogMove) {
  const moved = move.items.flatMap(({ id }) => {
    const found = locate(tree, id)
    return found ? [{ ...found.node, parent: move.toParent }] : []
  })
  if (moved.length === 0) return tree

  const remaining = without(tree, new Set(moved.map(({ id }) => id)))
  if (move.toParent === undefined) return placed(remaining, moved, move)

  function insert(nodes: BacklogNode[]): BacklogNode[] {
    return nodes.map((parent) => ({
      ...parent,
      children: parent.id === move.toParent ? placed(parent.children, moved, move) : insert(parent.children),
    }))
  }
  return insert(remaining)
}

// The moves that undo `move`, worked out from the tree before it. Moved items
// that sat together under one parent go back as one run, between the unmoved
// items around them. The runs go back in list order, so a run can follow one
// that is put back before it.
export function inverseMoves(tree: BacklogNode[], move: BacklogMove, levelOf: LevelOf): UndoMove[] {
  const movedIds = new Set(move.items.map(({ id }) => id))
  const lists: { parent?: BacklogNode; siblings: BacklogNode[] }[] = []
  for (const { id } of move.items) {
    const found = locate(tree, id)
    if (!found) continue
    const level = levelOf(found.node.type)
    const siblings = found.siblings.filter(({ type }) => levelOf(type) === level)
    if (!lists.some((list) => list.siblings[0] === siblings[0])) lists.push({ parent: found.parent, siblings })
  }

  return lists.flatMap(({ parent, siblings }) => {
    const undoMoves: UndoMove[] = []
    let start = 0
    while (start < siblings.length) {
      if (!movedIds.has(siblings[start].id)) {
        start += 1
        continue
      }
      // A run shares the real parent, which for top-level items may differ.
      const realParent = siblings[start].parent
      let end = start
      while (end + 1 < siblings.length && movedIds.has(siblings[end + 1].id) && siblings[end + 1].parent === realParent) end += 1

      const run = siblings.slice(start, end + 1)
      const next = siblings.slice(end + 1).find(({ id }) => !movedIds.has(id))
      // A parent link changes only when the move gave a new parent.
      const linkedTo = (node: BacklogNode) => move.toParent ?? node.parent
      undoMoves.push({
        move: {
          items: run.map((node) => ({ id: node.id, fromParent: linkedTo(node) })),
          toParent: realParent,
          previousId: siblings[start - 1]?.id ?? 0,
          nextId: next?.id ?? 0,
          ...(realParent === undefined && move.toParent !== undefined && { detach: true }),
        },
        treeParent: parent?.id,
      })
      start = end + 1
    }
    return undoMoves
  })
}

// Tags backlog item drags, so other drags (such as the columns menu) pass by.
export const itemDragKind = 'backlog-item'
export const isItemDrag = (data: Record<string | symbol, unknown>) => data.kind === itemDragKind

// `id` is the row the drag started on, and `rows` are the items that move.
export interface ItemDragData {
  kind: typeof itemDragKind
  id: number
  rows: DragRow[]
}

export const itemDragData = (data: Record<string | symbol, unknown>) => data as unknown as ItemDragData
