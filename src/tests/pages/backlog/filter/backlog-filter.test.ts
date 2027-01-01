import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  currentSprintValue,
  emptyFilter,
  facetOptions,
  facetValues,
  filterRows,
  isFiltering,
  toggleValue,
  type BacklogFilter,
} from '../../../../pages/backlog/filter/backlog-filter.ts'
import { buildTree, visibleRows, type BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'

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

  describe('sprints', () => {
    const inSprint = (id: number, sprint: string) =>
      item(id, 'Epic', { fields: { 'System.IterationPath': `Project\\${sprint}` } })
    const sprintTree = buildTree(
      [inSprint(1, '26_02'), inSprint(2, '25-14'), inSprint(3, 'Old'), inSprint(4, '26_10'), item(5, 'Epic')],
      [],
      types,
    )
    const sprint = (name: string, startDate: string, timeFrame: 'past' | 'current' | 'future') => ({
      id: name,
      name,
      path: `Project\\${name}`,
      attributes: { startDate, finishDate: startDate, timeFrame },
    })
    const iterations = [
      sprint('25-14', '2025-12-01T00:00:00Z', 'past'),
      sprint('26_02', '2026-01-12T00:00:00Z', 'past'),
      sprint('26_09', '2026-11-30T00:00:00Z', 'current'),
      sprint('26_10', '2026-12-14T00:00:00Z', 'future'),
    ]

    it('orders them by start date, undated ones after', () => {
      expect(facetOptions(sprintTree, 'iteration', types, iterations).map((option) => option.label)).toEqual([
        '25-14',
        '26_02',
        '26_10',
        'Old',
        'No iteration',
      ])
    })

    it('brings each sprint its dates and marks the current one', () => {
      const withCurrent = facetOptions([...sprintTree, ...buildTree([inSprint(6, '26_09')], [], types)], 'iteration', types, iterations)
      const byLabel = new Map(withCurrent.map((option) => [option.label, option]))
      expect(byLabel.get('26_09')).toMatchObject({ dates: expect.any(String), current: true })
      expect(byLabel.get('26_10')).toMatchObject({ dates: expect.any(String) })
      expect(byLabel.get('26_10')?.current).toBeUndefined()
      expect(byLabel.get('Old')).toEqual({ value: 'Project\\Old', label: 'Old', count: 1 })
      expect(byLabel.get('No iteration')).toEqual({ value: '', label: 'No iteration', count: 1 })
    })

    it('opens on the current sprint, or the next one when the current one has no items', () => {
      const options = facetOptions(sprintTree, 'iteration', types, iterations)
      expect(currentSprintValue(options, iterations)).toBe('Project\\26_10')

      const withCurrent = facetOptions([...sprintTree, ...buildTree([inSprint(6, '26_09')], [], types)], 'iteration', types, iterations)
      expect(currentSprintValue(withCurrent, iterations)).toBe('Project\\26_09')
    })

    it('opens at the top before the sprints have loaded', () => {
      expect(currentSprintValue(facetOptions(sprintTree, 'iteration'), [])).toBeUndefined()
    })
  })

  it('orders states from not started to done', () => {
    expect(facetOptions(tree, 'state').map((option) => option.value)).toEqual(['New', 'Approved', 'Committed'])
  })

  it('orders the states of other processes by their category', () => {
    const agile = buildTree([item(1, 'Epic', { state: 'Active' }), item(2, 'Epic', { state: 'New' }), item(3, 'Epic', { state: 'Resolved' })], [], types)
    const categories = { New: 'Proposed', Active: 'InProgress', Resolved: 'InProgress' }
    expect(facetOptions(agile, 'state', types, [], categories).map((option) => option.value)).toEqual(['New', 'Active', 'Resolved'])
  })

  it('names people first name first and brings their photo', () => {
    const photo = 'https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.daan'
    const daan = { displayName: 'Smit, Daan', uniqueName: 'daan.smit@example.com', imageUrl: photo }
    const withPhoto = buildTree([item(3, 'Epic', { assignedTo: daan.displayName, fields: { 'System.AssignedTo': daan } })], [], types)

    expect(facetOptions([...tree, ...withPhoto], 'assignedTo')).toEqual([
      { value: 'Smit, Daan', label: 'Daan Smit', count: 2, imageUrl: photo },
      { value: 'de Vries, Lotte', label: 'Lotte de Vries', count: 1 },
      { value: '', label: 'Unassigned', count: 5 },
    ])
  })

  it('reads facet values from the node', () => {
    const [epic] = tree
    expect(facetValues(epic.children[0].children[0], 'tags')).toEqual(['backend', 'feed'])
    expect(facetValues(epic, 'assignedTo')).toEqual([''])
  })
})
