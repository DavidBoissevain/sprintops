import { describe, expect, it } from 'vitest'
import { contextSelection, emptySelection, keepVisible, selectRow, type Selection } from '../../lib/row-selection.ts'

const visible = [1, 2, 3, 4, 5]

const ids = (selection: Selection<number>) => [...selection.ids].sort((a, b) => a - b)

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
    const selection = selectRow(emptySelection<number>(), visible, 3, 'range')

    expect(ids(selection)).toEqual([3])
    expect(selection.anchor).toBe(3)
  })

  it('acts like a plain click when the anchor is not visible', () => {
    const selection = selectRow({ ids: new Set([9]), anchor: 9 }, visible, 3, 'range')

    expect(ids(selection)).toEqual([3])
  })

  it('works with string ids, as sprints have', () => {
    const selection = selectRow({ ids: new Set(['b']), anchor: 'b' }, ['a', 'b', 'c', 'd'], 'd', 'range')

    expect([...selection.ids]).toEqual(['b', 'c', 'd'])
  })
})

describe('keepVisible', () => {
  it('drops hidden rows and a hidden anchor', () => {
    const selection = keepVisible({ ids: new Set([1, 6, 7]), anchor: 7 }, visible)

    expect(ids(selection)).toEqual([1])
    expect(selection.anchor).toBeUndefined()
  })

  it('returns the same selection when every row is still visible', () => {
    const selection: Selection<number> = { ids: new Set([2, 3]), anchor: 2 }

    expect(keepVisible(selection, visible)).toBe(selection)
  })
})

describe('contextSelection', () => {
  it('keeps the selection when right-clicking a selected row', () => {
    const selection: Selection<number> = { ids: new Set([2, 3]), anchor: 2 }

    expect(contextSelection(selection, 3)).toBe(selection)
  })

  it('selects only an unselected row that is right-clicked', () => {
    const selection = contextSelection({ ids: new Set([2, 3]), anchor: 2 }, 5)

    expect(ids(selection)).toEqual([5])
    expect(selection.anchor).toBe(5)
  })
})
