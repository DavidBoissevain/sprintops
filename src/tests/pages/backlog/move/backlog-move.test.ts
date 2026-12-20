import { describe, expect, it } from 'vitest'
import { applyMove, dropKind, inverseMoves, levelsOf, resolveMove, type BacklogMove, type DragRow } from '../../../../pages/backlog/move/backlog-move.ts'
import { buildTree, type BacklogItem, type BacklogLink } from '../../../../pages/backlog/backlog-tree.ts'

const types = ['Epic', 'Feature', 'Product Backlog Item']
const levels = levelsOf(types)

const row = (id: number, type: string, depth: number, parent?: number): DragRow => ({ id, type, depth, parent })

describe('dropKind', () => {
  it('reorders rows of the same level under a parent', () => {
    expect(dropKind([row(1, 'Feature', 1, 9)], row(2, 'Feature', 1, 8), levels)).toBe('edge')
  })

  it('reorders Epics at the top level', () => {
    expect(dropKind([row(1, 'Epic', 0)], row(2, 'Epic', 0), levels)).toBe('edge')
  })

  it('does not reorder orphans at the top level', () => {
    expect(dropKind([row(1, 'Feature', 0)], row(2, 'Feature', 0), levels)).toBeUndefined()
    expect(dropKind([row(1, 'Feature', 1, 9)], row(2, 'Feature', 0), levels)).toBeUndefined()
  })

  it('moves an item into a row one level up', () => {
    expect(dropKind([row(1, 'Feature', 1, 9)], row(8, 'Epic', 0), levels)).toBe('inside')
    expect(dropKind([row(1, 'Product Backlog Item', 2, 9)], row(8, 'Feature', 1, 7), levels)).toBe('inside')
  })

  it('moves an orphan into a parent', () => {
    expect(dropKind([row(1, 'Product Backlog Item', 0)], row(8, 'Feature', 1, 7), levels)).toBe('inside')
    expect(dropKind([row(1, 'Feature', 0, 5)], row(8, 'Epic', 0), levels)).toBe('inside')
  })

  it('does not accept the current parent', () => {
    expect(dropKind([row(1, 'Feature', 1, 8)], row(8, 'Epic', 0), levels)).toBeUndefined()
  })

  it('does not put a backlog item directly under an Epic', () => {
    expect(dropKind([row(1, 'Product Backlog Item', 2, 9)], row(8, 'Epic', 0), levels)).toBeUndefined()
  })

  it('does not accept a lower level, which also rules out an item inside itself', () => {
    expect(dropKind([row(1, 'Epic', 0)], row(2, 'Feature', 1, 1), levels)).toBeUndefined()
    expect(dropKind([row(1, 'Feature', 1, 9)], row(2, 'Product Backlog Item', 2, 1), levels)).toBeUndefined()
  })

  it('does not accept the item itself', () => {
    expect(dropKind([row(1, 'Feature', 1, 9)], row(1, 'Feature', 1, 9), levels)).toBeUndefined()
  })

  it('does not accept any of several dragged items', () => {
    expect(dropKind([row(1, 'Feature', 1, 9), row(2, 'Feature', 1, 9)], row(2, 'Feature', 1, 9), levels)).toBeUndefined()
    expect(dropKind([row(1, 'Feature', 1, 9), row(2, 'Feature', 1, 9)], row(3, 'Feature', 1, 9), levels)).toBe('edge')
  })

  it('takes several items into a parent unless all of them are already there', () => {
    expect(dropKind([row(1, 'Feature', 1, 8), row(2, 'Feature', 1, 9)], row(8, 'Epic', 0), levels)).toBe('inside')
    expect(dropKind([row(1, 'Feature', 1, 8), row(2, 'Feature', 1, 8)], row(8, 'Epic', 0), levels)).toBeUndefined()
  })

  it('takes no drop above or below a fixed row', () => {
    expect(dropKind([row(1, 'Feature', 1, 9)], { ...row(2, 'Feature', 1, 8), fixed: true }, levels)).toBeUndefined()
  })

  it('gives each type of the backlog its own level, from the top down', () => {
    expect(types.map(levels)).toEqual([0, 1, 2])
  })
})

// Epic 1 holds Features 11, 12 and 13. Feature 11 holds items 111, 112 and 113.
// Epic 2 is empty, and so is Feature 13. Feature 3 is an orphan under a closed parent.
function sampleTree() {
  const items: BacklogItem[] = [
    { id: 1, type: 'Epic', title: '', state: 'New', order: 1, fields: {} },
    { id: 2, type: 'Epic', title: '', state: 'New', order: 2, fields: {} },
    { id: 3, type: 'Feature', title: '', state: 'New', order: 3, parent: 99, fields: {} },
    { id: 11, type: 'Feature', title: '', state: 'New', order: 11, parent: 1, fields: {} },
    { id: 12, type: 'Feature', title: '', state: 'New', order: 12, parent: 1, fields: {} },
    { id: 13, type: 'Feature', title: '', state: 'New', order: 13, parent: 1, fields: {} },
    { id: 111, type: 'Product Backlog Item', title: '', state: 'New', order: 111, parent: 11, fields: {} },
    { id: 112, type: 'Product Backlog Item', title: '', state: 'New', order: 112, parent: 11, fields: {} },
    { id: 113, type: 'Product Backlog Item', title: '', state: 'New', order: 113, parent: 11, fields: {} },
  ]
  const links: BacklogLink[] = items.flatMap(({ id, parent }) => (parent && parent !== 99 ? [{ parent, child: id }] : []))
  return buildTree(items, links, types)
}

const children = (tree: ReturnType<typeof sampleTree>, id: number) =>
  tree.flatMap(function find(node): number[] {
    return node.id === id ? node.children.map((child) => child.id) : node.children.flatMap(find)
  })

describe('resolveMove', () => {
  const tree = sampleTree()

  it('moves to the top of the same parent', () => {
    expect(resolveMove(tree, [113], 111, 'above', levels)).toEqual({ items: [{ id: 113, fromParent: 11 }], toParent: 11, previousId: 0, nextId: 111 })
  })

  it('moves to the middle of the same parent', () => {
    expect(resolveMove(tree, [113], 112, 'above', levels)).toEqual({ items: [{ id: 113, fromParent: 11 }], toParent: 11, previousId: 111, nextId: 112 })
    expect(resolveMove(tree, [111], 112, 'below', levels)).toEqual({ items: [{ id: 111, fromParent: 11 }], toParent: 11, previousId: 112, nextId: 113 })
  })

  it('moves to the bottom of the same parent', () => {
    expect(resolveMove(tree, [111], 113, 'below', levels)).toEqual({ items: [{ id: 111, fromParent: 11 }], toParent: 11, previousId: 113, nextId: 0 })
  })

  it('leaves out the moved item when finding neighbours', () => {
    expect(resolveMove(tree, [112], 113, 'below', levels)).toEqual({ items: [{ id: 112, fromParent: 11 }], toParent: 11, previousId: 113, nextId: 0 })
  })

  it('moves to the bottom of a new parent', () => {
    expect(resolveMove(tree, [12], 2, 'inside', levels)).toEqual({ items: [{ id: 12, fromParent: 1 }], toParent: 2, previousId: 0, nextId: 0 })
    expect(resolveMove(tree, [3], 1, 'inside', levels)).toEqual({ items: [{ id: 3, fromParent: 99 }], toParent: 1, previousId: 13, nextId: 0 })
  })

  it('moves between the children of a new parent', () => {
    expect(resolveMove(sampleTreeWithItemIn12(), [121], 112, 'above', levels)).toEqual({ items: [{ id: 121, fromParent: 12 }], toParent: 11, previousId: 111, nextId: 112 })
  })

  it('reorders Epics without counting the orphans beside them', () => {
    expect(resolveMove(tree, [1], 2, 'below', levels)).toEqual({ items: [{ id: 1, fromParent: undefined }], toParent: undefined, previousId: 2, nextId: 0 })
  })

  it('moves several items together, in the given order, leaving them out as neighbours', () => {
    expect(resolveMove(tree, [111, 113], 112, 'below', levels)).toEqual({
      items: [{ id: 111, fromParent: 11 }, { id: 113, fromParent: 11 }],
      toParent: 11,
      previousId: 112,
      nextId: 0,
    })
  })

  it('moves items from different parents next to a row', () => {
    expect(resolveMove(sampleTreeWithItemIn12(), [121, 112], 111, 'above', levels)).toEqual({
      items: [{ id: 121, fromParent: 12 }, { id: 112, fromParent: 11 }],
      toParent: 11,
      previousId: 0,
      nextId: 111,
    })
  })

  it('moves several items to the bottom of a new parent', () => {
    expect(resolveMove(tree, [11, 3], 2, 'inside', levels)).toEqual({
      items: [{ id: 11, fromParent: 1 }, { id: 3, fromParent: 99 }],
      toParent: 2,
      previousId: 0,
      nextId: 0,
    })
  })

  it('returns nothing when several items would stay where they are', () => {
    expect(resolveMove(tree, [111, 112], 113, 'above', levels)).toBeUndefined()
    expect(resolveMove(tree, [12, 13], 11, 'below', levels)).toBeUndefined()
  })

  it('moves several items that are together but out of order', () => {
    expect(resolveMove(tree, [112, 111], 113, 'above', levels)).toEqual({
      items: [{ id: 112, fromParent: 11 }, { id: 111, fromParent: 11 }],
      toParent: 11,
      previousId: 0,
      nextId: 113,
    })
  })

  it('returns nothing when the item would stay where it is', () => {
    expect(resolveMove(tree, [112], 111, 'below', levels)).toBeUndefined()
    expect(resolveMove(tree, [112], 113, 'above', levels)).toBeUndefined()
    expect(resolveMove(tree, [1], 2, 'above', levels)).toBeUndefined()
  })
})

function sampleTreeWithItemIn12() {
  return applyMove(sampleTree(), { items: [{ id: 113, fromParent: 11 }], toParent: 12, previousId: 0, nextId: 0 }).map(function rename(node): typeof node {
    return { ...node, id: node.id === 113 ? 121 : node.id, children: node.children.map(rename) }
  })
}

describe('applyMove', () => {
  const tree = sampleTree()

  it('reorders within a parent', () => {
    const moved = applyMove(tree, { items: [{ id: 113, fromParent: 11 }], toParent: 11, previousId: 0, nextId: 111 })

    expect(children(moved, 11)).toEqual([113, 111, 112])
  })

  it('moves to the bottom of a new parent and records the parent', () => {
    const moved = applyMove(tree, { items: [{ id: 112, fromParent: 11 }], toParent: 12, previousId: 0, nextId: 0 })

    expect(children(moved, 11)).toEqual([111, 113])
    expect(children(moved, 12)).toEqual([112])
    expect(resolveMove(moved, [112], 13, 'inside', levels)?.items[0]?.fromParent).toBe(12)
  })

  it('takes an orphan off the top level', () => {
    const moved = applyMove(tree, { items: [{ id: 3, fromParent: 99 }], toParent: 1, previousId: 13, nextId: 0 })

    expect(moved.map((node) => node.id)).toEqual([1, 2])
    expect(children(moved, 1)).toEqual([11, 12, 13, 3])
  })

  it('reorders Epics at the top level, above the orphans', () => {
    const moved = applyMove(tree, { items: [{ id: 1 }], previousId: 2, nextId: 0 })

    expect(moved.map((node) => node.id)).toEqual([2, 1, 3])
  })

  it('places several items together in the given order', () => {
    const moved = applyMove(tree, { items: [{ id: 113, fromParent: 11 }, { id: 111, fromParent: 11 }], toParent: 12, previousId: 0, nextId: 0 })

    expect(children(moved, 11)).toEqual([112])
    expect(children(moved, 12)).toEqual([113, 111])
  })

  it('leaves the original tree untouched', () => {
    applyMove(tree, { items: [{ id: 112, fromParent: 11 }], toParent: 12, previousId: 0, nextId: 0 })

    expect(children(tree, 11)).toEqual([111, 112, 113])
  })
})

describe('inverseMoves', () => {
  const tree = sampleTree()

  // The tree after `move`, then after its undo, placed as the backlog shows it.
  function roundTrip(before: typeof tree, move: BacklogMove) {
    const undo = inverseMoves(before, move, levels)
    const after = applyMove(before, move)
    return undo.reduce((current, { move: back, treeParent }) => applyMove(current, { ...back, toParent: treeParent }), after)
  }

  it('puts a reordered item back between its old neighbours', () => {
    const move = resolveMove(tree, [113], 111, 'above', levels) as BacklogMove

    expect(inverseMoves(tree, move, levels)).toEqual([
      { move: { items: [{ id: 113, fromParent: 11 }], toParent: 11, previousId: 112, nextId: 0 }, treeParent: 11 },
    ])
    expect(children(roundTrip(tree, move), 11)).toEqual([111, 112, 113])
  })

  it('moves neighbouring items back as one run, with the parent link they had', () => {
    const move = resolveMove(tree, [111, 112], 12, 'inside', levels) as BacklogMove

    expect(inverseMoves(tree, move, levels)).toEqual([
      {
        move: { items: [{ id: 111, fromParent: 12 }, { id: 112, fromParent: 12 }], toParent: 11, previousId: 0, nextId: 113 },
        treeParent: 11,
      },
    ])
    expect(children(roundTrip(tree, move), 11)).toEqual([111, 112, 113])
  })

  it('splits items that were apart into runs, each placed after the one before', () => {
    const move = resolveMove(tree, [111, 113], 13, 'inside', levels) as BacklogMove

    expect(inverseMoves(tree, move, levels).map(({ move: back }) => [back.items.map(({ id }) => id), back.previousId, back.nextId])).toEqual([
      [[111], 0, 112],
      [[113], 112, 0],
    ])
    expect(children(roundTrip(tree, move), 11)).toEqual([111, 112, 113])
  })

  it('returns items from different parents to each of them', () => {
    const before = sampleTreeWithItemIn12()
    const move = resolveMove(before, [112, 121], 13, 'inside', levels) as BacklogMove
    const undo = inverseMoves(before, move, levels)

    expect(undo.map(({ move: back }) => [back.items, back.toParent])).toEqual([
      [[{ id: 112, fromParent: 13 }], 11],
      [[{ id: 121, fromParent: 13 }], 12],
    ])
    const after = roundTrip(before, move)
    expect(children(after, 11)).toEqual([111, 112])
    expect(children(after, 12)).toEqual([121])
  })

  it('links an orphan back to its closed parent, under the top level', () => {
    const move = resolveMove(tree, [3], 2, 'inside', levels) as BacklogMove

    expect(inverseMoves(tree, move, levels)).toEqual([{ move: { items: [{ id: 3, fromParent: 2 }], toParent: 99, previousId: 0, nextId: 0 }, treeParent: undefined }])
    expect(roundTrip(tree, move).map((node) => node.id)).toEqual([1, 2, 3])
  })

  it('removes the new parent link from an item that had none', () => {
    const orphan = { id: 4, type: 'Feature', title: '', state: 'New', fields: {}, children: [] }
    const before = [...tree, orphan]
    const move = resolveMove(before, [4], 2, 'inside', levels) as BacklogMove

    expect(inverseMoves(before, move, levels)[0].move).toMatchObject({ items: [{ id: 4, fromParent: 2 }], toParent: undefined, detach: true })
  })

  it('reorders Epics back without touching links', () => {
    const move = resolveMove(tree, [1], 2, 'below', levels) as BacklogMove
    const [undo] = inverseMoves(tree, move, levels)

    expect(undo.move).toEqual({ items: [{ id: 1, fromParent: undefined }], toParent: undefined, previousId: 0, nextId: 2 })
    expect(roundTrip(tree, move).map((node) => node.id)).toEqual([1, 2, 3])
  })
})
