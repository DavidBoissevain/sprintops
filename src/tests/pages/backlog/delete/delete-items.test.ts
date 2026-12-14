import { describe, expect, it } from 'vitest'
import { buildTree, type BacklogItem, type BacklogLink } from '../../../../pages/backlog/backlog-tree.ts'
import { childIds, deleteTargets, withoutItems } from '../../../../pages/backlog/delete/delete-items.ts'

const types = ['Epic', 'Feature', 'Product Backlog Item']

// Epic 1 holds Features 11 and 12, and Feature 11 holds item 111. Epic 2 is empty.
function sampleTree() {
  const items: BacklogItem[] = [
    { id: 1, type: 'Epic', title: 'One', state: 'New', order: 1, fields: {} },
    { id: 2, type: 'Epic', title: 'Two', state: 'New', order: 2, fields: {} },
    { id: 11, type: 'Feature', title: 'Eleven', state: 'New', order: 11, parent: 1, fields: {} },
    { id: 12, type: 'Feature', title: 'Twelve', state: 'New', order: 12, parent: 1, fields: {} },
    { id: 111, type: 'Product Backlog Item', title: 'Item', state: 'New', order: 111, parent: 11, fields: {} },
  ]
  const links: BacklogLink[] = items.flatMap(({ id, parent }) => (parent ? [{ parent, child: id }] : []))
  return buildTree(items, links, types)
}

const tree = sampleTree()
const [epic1, epic2] = tree
const [feature11] = epic1.children

// From the descendants query: also a Task (1111) and a closed Feature (13) the backlog doesn't show.
const links: BacklogLink[] = [
  { parent: 1, child: 11 },
  { parent: 1, child: 12 },
  { parent: 1, child: 13 },
  { parent: 11, child: 111 },
  { parent: 111, child: 1111 },
]

describe('childIds', () => {
  it('finds children at any depth, including ones the backlog does not show', () => {
    expect(childIds([epic1], links).sort((a, b) => a - b)).toEqual([11, 12, 13, 111, 1111])
  })

  it('leaves out selected items', () => {
    expect(childIds([epic1, feature11], links).sort((a, b) => a - b)).toEqual([12, 13, 111, 1111])
  })

  it('is empty without children', () => {
    expect(childIds([epic2], links)).toEqual([])
  })
})

describe('deleteTargets', () => {
  it('deletes only the selected items, with the parent each had', () => {
    expect(deleteTargets([feature11, epic2], links, false)).toEqual([
      { id: 11, parent: 1, title: 'Eleven' },
      { id: 2, parent: undefined, title: 'Two' },
    ])
  })

  it('adds every child with its parent when asked', () => {
    const targets = deleteTargets([feature11], links, true)

    expect(targets).toEqual([
      { id: 11, parent: 1, title: 'Eleven' },
      { id: 111, parent: 11 },
      { id: 1111, parent: 111 },
    ])
  })

  it('counts an item selected under another selected item once', () => {
    const ids = deleteTargets([epic1, feature11], links, true).map(({ id }) => id)

    expect(ids).toHaveLength(new Set(ids).size)
    expect(ids).toHaveLength(6)
  })
})

describe('withoutItems', () => {
  it('removes items with their children', () => {
    const left = withoutItems(tree, new Set([1, 11, 12, 111]), types)

    expect(left.map(({ id }) => id)).toEqual([2])
  })

  it('moves children that stay to the top level, after the levels above them', () => {
    const left = withoutItems(tree, new Set([1]), types)

    expect(left.map(({ id }) => id)).toEqual([2, 11, 12])
    expect(left[1].children.map(({ id }) => id)).toEqual([111])
  })

  it('keeps the child of a deleted item', () => {
    const left = withoutItems(tree, new Set([11]), types)

    expect(left.map(({ id }) => id)).toEqual([1, 2, 111])
    expect(left[0].children.map(({ id }) => id)).toEqual([12])
  })
})
