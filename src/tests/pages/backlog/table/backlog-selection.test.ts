import { describe, expect, it } from 'vitest'
import { emptySelection, type Selection } from '../../../../lib/row-selection.ts'
import { levelsOf } from '../../../../pages/backlog/move/backlog-move.ts'
import { dragSelection } from '../../../../pages/backlog/table/backlog-selection.ts'
import { buildTree, visibleRows, type BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'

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

  const selected = (...ids: number[]): Selection<number> => ({ ids: new Set(ids) })
  const dragged = (selection: Selection<number>, grabbedId: number) => dragSelection(rows, levelsOf(types), selection, grabbedId)?.map(({ id }) => id)

  it('drags an unselected row alone', () => {
    expect(dragged(selected(111, 112), 121)).toEqual([121])
  })

  it('describes the dragged rows for the drop rules', () => {
    expect(dragSelection(rows, levelsOf(types), emptySelection<number>(), 111)).toEqual([{ id: 111, type: 'Product Backlog Item', parent: 11, depth: 2 }])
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
