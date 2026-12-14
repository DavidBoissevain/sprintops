import { describe, expect, it } from 'vitest'
import { contextSelection, dragSelection, emptySelection, keepVisible, selectRow, type Selection } from '../../../../pages/backlog/table/backlog-selection.ts'
import { buildTree, visibleRows, type BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'

const visible = [1, 2, 3, 4, 5]

const ids = (selection: Selection) => [...selection.ids].sort((a, b) => a - b)

describe('selectRow', () => {
  it('selects only the clicked row on a plain click', () => {
    const selection = selectRow({ ids: new Set([1, 2]), anchor: 1 }, visible, 4, 'only')

    expect(ids(selection)).toEqual([4])
    expect(selection.anchor).toBe(4)
  })

  it('adds and removes single rows with Ctrl, moving the anchor', () => {
    const added = selectRow({ ids: new Set([1]), anchor: 1 }, visible, 3, 'toggle')
    expect(ids(added)).toEqual([1, 3])
    expect(added.anchor).toBe(3)

    const removed = selectRow(added, visible, 1, 'toggle')
    expect(ids(removed)).toEqual([3])
    expect(removed.anchor).toBe(1)
  })

  it('selects a range downward from the anchor', () => {
    const selection = selectRow({ ids: new Set([2]), anchor: 2 }, visible, 4, 'range')

    expect(ids(selection)).toEqual([2, 3, 4])
    expect(selection.anchor).toBe(2)
  })

  it('selects a range upward from the anchor', () => {
    const selection = selectRow({ ids: new Set([4]), anchor: 4 }, visible, 1, 'range')

    expect(ids(selection)).toEqual([1, 2, 3, 4])
  })

  it('replaces the previous range when Shift+clicking again', () => {
    const first = selectRow({ ids: new Set([3]), anchor: 3 }, visible, 5, 'range')
    const second = selectRow(first, visible, 2, 'range')

    expect(ids(second)).toEqual([2, 3])
  })

  it('starts a range from the last Ctrl+clicked row', () => {
    const toggled = selectRow({ ids: new Set([1]), anchor: 1 }, visible, 4, 'toggle')
    const selection = selectRow(toggled, visible, 5, 'range')

    expect(ids(selection)).toEqual([4, 5])
  })

  it('acts like a plain click when there is no anchor', () => {
    const selection = selectRow(emptySelection, visible, 3, 'range')

    expect(ids(selection)).toEqual([3])
    expect(selection.anchor).toBe(3)
  })

  it('acts like a plain click when the anchor is not visible', () => {
    const selection = selectRow({ ids: new Set([9]), anchor: 9 }, visible, 3, 'range')

    expect(ids(selection)).toEqual([3])
  })
})

describe('keepVisible', () => {
  it('drops hidden rows and a hidden anchor', () => {
    const selection = keepVisible({ ids: new Set([1, 6, 7]), anchor: 7 }, visible)

    expect(ids(selection)).toEqual([1])
    expect(selection.anchor).toBeUndefined()
  })

  it('returns the same selection when every row is still visible', () => {
    const selection: Selection = { ids: new Set([2, 3]), anchor: 2 }

    expect(keepVisible(selection, visible)).toBe(selection)
  })
})

describe('contextSelection', () => {
  it('keeps the selection when right-clicking a selected row', () => {
    const selection: Selection = { ids: new Set([2, 3]), anchor: 2 }

    expect(contextSelection(selection, 3)).toBe(selection)
  })

  it('selects only an unselected row that is right-clicked', () => {
    const selection = contextSelection({ ids: new Set([2, 3]), anchor: 2 }, 5)

    expect(ids(selection)).toEqual([5])
    expect(selection.anchor).toBe(5)
  })
})

describe('dragSelection', () => {
  const types = ['Epic', 'Feature', 'Product Backlog Item']

  // Epic 1 holds Features 11 and 12. Feature 11 holds items 111 and 112, Feature 12 holds item 121.
  const items: BacklogItem[] = [
    { id: 1, type: 'Epic', title: '', state: 'New', order: 1, fields: {} },
    { id: 11, type: 'Feature', title: '', state: 'New', order: 11, parent: 1, fields: {} },
    { id: 12, type: 'Feature', title: '', state: 'New', order: 12, parent: 1, fields: {} },
    { id: 111, type: 'Product Backlog Item', title: '', state: 'New', order: 111, parent: 11, fields: {} },
    { id: 112, type: 'Product Backlog Item', title: '', state: 'New', order: 112, parent: 11, fields: {} },
    { id: 121, type: 'Product Backlog Item', title: '', state: 'New', order: 121, parent: 12, fields: {} },
  ]
  const links = items.flatMap(({ id, parent }) => (parent ? [{ parent, child: id }] : []))
  const rows = visibleRows(buildTree(items, links, types), new Set([1, 11, 12]))

  const selected = (...ids: number[]): Selection => ({ ids: new Set(ids) })
  const dragged = (selection: Selection, grabbedId: number) => dragSelection(rows, types, selection, grabbedId)?.map(({ id }) => id)

  it('drags an unselected row alone', () => {
    expect(dragged(selected(111, 112), 121)).toEqual([121])
  })

  it('describes the dragged rows for the drop rules', () => {
    expect(dragSelection(rows, types, emptySelection, 111)).toEqual([{ id: 111, type: 'Product Backlog Item', parent: 11, depth: 2 }])
  })

  it('drags every selected row of one level, top to bottom', () => {
    expect(dragged(selected(121, 111), 121)).toEqual([111, 121])
  })

  it('drags the highest level when the lower rows sit inside it', () => {
    expect(dragged(selected(11, 111, 112), 112)).toEqual([11])
    expect(dragged(selected(1, 12, 121), 12)).toEqual([1])
  })

  it('refuses a selected row that is outside the highest level', () => {
    expect(dragged(selected(11, 121), 11)).toBeUndefined()
    expect(dragged(selected(11, 121), 121)).toBeUndefined()
  })
})
