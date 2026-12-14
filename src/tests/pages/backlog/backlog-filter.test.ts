import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  emptyFilter,
  facetOptions,
  facetValues,
  filterRows,
  isFiltering,
  toggleValue,
  type BacklogFilter,
} from '../../../pages/backlog/backlog-filter.ts'
import { buildTree, visibleRows, type BacklogItem } from '../../../pages/backlog/backlog-tree.ts'

const types = ['Epic', 'Feature', 'Product Backlog Item']

const item = (id: number, type: string, extra: Partial<BacklogItem> = {}): BacklogItem => ({
  id,
  type,
  title: `Item ${id}`,
  state: 'New',
  order: id,
  fields: {},
  ...extra,
})

// Epic 1 > Feature 11 > items 111 and 112. Epic 2 > item 211 straight under a Feature 21.
function sampleTree() {
  const items = [
    item(1, 'Epic', { title: 'Travel information' }),
    item(11, 'Feature', { title: 'Delay feed', state: 'Committed' }),
    item(111, 'Product Backlog Item', {
      title: 'Publish delay events',
      assignedTo: 'de Vries, Lotte',
      fields: { 'System.Tags': 'backend; feed', 'System.IterationPath': 'Project\\Sprint 24' },
    }),
    item(112, 'Product Backlog Item', { title: 'Show delay reason', state: 'Approved', fields: { 'System.Tags': 'ui', 'System.IterationPath': 'Project' } }),
    item(2, 'Epic', { title: 'Maintenance planning' }),
    item(21, 'Feature', { title: 'Possession calendar' }),
    item(211, 'Product Backlog Item', { title: 'Import possessions', assignedTo: 'Smit, Daan', fields: { 'System.Tags': 'backend' } }),
  ]
  const links = [
    { parent: 1, child: 11 },
    { parent: 11, child: 111 },
    { parent: 11, child: 112 },
    { parent: 2, child: 21 },
    { parent: 21, child: 211 },
  ]
  return buildTree(items, links, types)
}

const ids = (rows: { node: { id: number }; context?: boolean }[]) => rows.map(({ node, context }) => (context ? `(${node.id})` : node.id))
const filter = (patch: Partial<BacklogFilter>): BacklogFilter => ({ ...emptyFilter, ...patch })

describe('filterRows', () => {
  const tree = sampleTree()

  it('matches the title, case ignored, and keeps the parents as context', () => {
    expect(ids(filterRows(tree, filter({ keyword: 'DELAY' })))).toEqual([`(1)`, 11, 111, 112])
  })

  it('matches by ID', () => {
    expect(ids(filterRows(tree, filter({ keyword: '211' })))).toEqual(['(2)', '(21)', 211])
  })

  it('combines facets with AND and values within a facet with OR', () => {
    const both = filter({ selected: { state: ['New', 'Approved'], tags: ['backend'] } })
    expect(ids(filterRows(tree, both))).toEqual(['(1)', '(11)', 111, '(2)', '(21)', 211])

    const narrower = filter({ selected: { state: ['Approved'], tags: ['backend'] } })
    expect(filterRows(tree, narrower)).toEqual([])
  })

  it('matches an item when any of its tags is selected', () => {
    expect(ids(filterRows(tree, filter({ selected: { tags: ['feed'] } })))).toEqual(['(1)', '(11)', 111])
  })

  it('treats a root iteration path as no iteration', () => {
    const noSprint = filterRows(tree, filter({ selected: { iteration: [''], type: ['Product Backlog Item'] } }))
    expect(ids(noSprint)).toEqual(['(1)', '(11)', 112, '(2)', '(21)', 211])
  })

  it('finds unassigned items with the empty value', () => {
    expect(ids(filterRows(tree, filter({ selected: { assignedTo: [''], type: ['Product Backlog Item'] } })))).toEqual(['(1)', '(11)', 112])
  })

  it('is not filtering with an empty keyword and no values', () => {
    const blank = filter({ keyword: '  ', selected: { state: [] } })
    expect(isFiltering(blank)).toBe(false)
    expect(isFiltering(toggleValue(blank, 'state', 'New'))).toBe(true)
    // Unfiltered, the backlog uses its own collapsed rows.
    expect(ids(visibleRows(tree, new Set()))).toEqual([1, 2])
  })

  it('counts the keyword and each field with values as one filter', () => {
    expect(activeFilterCount(filter({ keyword: ' ', selected: { state: [] } }))).toBe(0)
    expect(activeFilterCount(filter({ keyword: 'delay', selected: { state: ['New', 'Approved'], tags: ['ui'], type: [] } }))).toBe(3)
  })
})

describe('facetOptions', () => {
  const tree = sampleTree()

  it('counts tags and lists "none" last', () => {
    expect(facetOptions(tree, 'tags')).toEqual([
      { value: 'backend', label: 'backend', count: 2 },
      { value: 'feed', label: 'feed', count: 1 },
      { value: 'ui', label: 'ui', count: 1 },
      { value: '', label: 'No tags', count: 4 },
    ])
  })

  it('orders types as the backlog does and labels sprints by name', () => {
    expect(facetOptions(tree, 'type', types).map((option) => option.value)).toEqual(types)
    expect(facetOptions(tree, 'iteration').map((option) => option.label)).toEqual(['Sprint 24', 'No iteration'])
  })

  it('orders states from not started to done', () => {
    expect(facetOptions(tree, 'state').map((option) => option.value)).toEqual(['New', 'Approved', 'Committed'])
  })

  it('reads facet values from the node', () => {
    const [epic] = tree
    expect(facetValues(epic.children[0].children[0], 'tags')).toEqual(['backend', 'feed'])
    expect(facetValues(epic, 'assignedTo')).toEqual([''])
  })
})
