import { describe, expect, it } from 'vitest'
import {
  availableColumns,
  columnCatalogue,
  defaultColumnSettings,
  moveColumn,
  parseColumnSettings,
  rollups,
  shownColumns,
  toggleColumn,
} from '../../../pages/backlog/backlog-columns.ts'
import { buildTree, type BacklogItem } from '../../../pages/backlog/backlog-tree.ts'

const effort = 'Microsoft.VSTS.Scheduling.Effort'
const storyPoints = 'Microsoft.VSTS.Scheduling.StoryPoints'
const systemFields = [
  'System.Id', 'System.State', 'System.AssignedTo', 'System.IterationPath', 'System.Tags', 'System.AreaPath',
  'System.BoardColumn', 'System.Reason', 'System.CreatedDate', 'System.CreatedBy', 'System.ChangedDate', 'System.ChangedBy',
]
const names = (fields: string[], extra: [string, string][] = []) =>
  new Map<string, string>([...fields.map((field) => [field, field] as [string, string]), ...extra])

describe('availableColumns', () => {
  it('hides columns whose field the team lacks', () => {
    // As in an Agile project: Story Points, no Business Value or Target Date.
    const columns = availableColumns(
      columnCatalogue(storyPoints),
      names([...systemFields, 'Microsoft.VSTS.Common.ValueArea'], [[storyPoints, 'Story Points']]),
    )
    const ids = columns.map((column) => column.id)

    expect(ids).not.toContain('businessValue')
    expect(ids).not.toContain('targetDate')
    expect(ids).toContain('valueArea')
  })

  it('labels effort with the field name', () => {
    const columns = availableColumns(columnCatalogue(storyPoints), names(systemFields, [[storyPoints, 'Story Points']]))

    expect(columns.find((column) => column.id === 'effort')?.label).toBe('Story Points')
    expect(columns.find((column) => column.id === 'sumEffort')?.label).toBe('Sum of story points')
  })

  it('drops effort and its rollup when the effort field is missing', () => {
    const ids = availableColumns(columnCatalogue(effort), names(systemFields)).map((column) => column.id)

    expect(ids).not.toContain('effort')
    expect(ids).not.toContain('sumEffort')
    expect(ids).toContain('progress')
  })
})

describe('column settings', () => {
  it('shows the defaults in their order', () => {
    const columns = availableColumns(columnCatalogue(effort), names([...systemFields, effort], [[effort, 'Effort']]))

    expect(shownColumns(columns, defaultColumnSettings).map((column) => column.id)).toEqual(['state', 'assignedTo', 'effort', 'iteration', 'tags'])
  })

  it('falls back to the defaults for unreadable storage', () => {
    expect(parseColumnSettings(null)).toEqual(defaultColumnSettings)
    expect(parseColumnSettings('nonsense')).toEqual(defaultColumnSettings)
    expect(parseColumnSettings({ order: 'x', shown: [] })).toEqual(defaultColumnSettings)
  })

  it('drops unknown ids and appends new columns, hidden', () => {
    const parsed = parseColumnSettings({ order: ['tags', 'gone', 'state', 'tags'], shown: ['tags', 'gone', 7] })

    expect(parsed.order.slice(0, 2)).toEqual(['tags', 'state'])
    expect(parsed.order).toHaveLength(defaultColumnSettings.order.length)
    expect(parsed.shown).toEqual(['tags'])
  })

  it('toggles and moves columns', () => {
    const settings = { order: ['state', 'assignedTo', 'effort'], shown: ['state'] }

    expect(toggleColumn(settings, 'effort').shown).toEqual(['state', 'effort'])
    expect(toggleColumn(settings, 'state').shown).toEqual([])
    expect(moveColumn(settings, 'effort', 'state', 'top').order).toEqual(['effort', 'state', 'assignedTo'])
    expect(moveColumn(settings, 'state', 'effort', 'bottom').order).toEqual(['assignedTo', 'effort', 'state'])
    expect(moveColumn(settings, 'state', 'state', 'top')).toBe(settings)
  })
})

describe('rollups', () => {
  const item = (id: number, type: string, state: string, points?: number): BacklogItem => ({
    id,
    type,
    state,
    title: '',
    order: id,
    fields: points === undefined ? {} : { [effort]: points },
  })

  it('averages leaf progress and sums leaf effort', () => {
    const tree = buildTree(
      [item(1, 'Epic', 'New'), item(11, 'Feature', 'New'), item(111, 'PBI', 'Committed', 5), item(112, 'PBI', 'New', 3), item(12, 'Feature', 'Approved')],
      [
        { parent: 1, child: 11 },
        { parent: 1, child: 12 },
        { parent: 11, child: 111 },
        { parent: 11, child: 112 },
      ],
      ['Epic', 'Feature', 'PBI'],
    )
    const result = rollups(tree, effort)

    expect(result.get(11)).toEqual({ progress: 0.25, sumEffort: 8 })
    // Leaves 111 (0.5), 112 (0) and the childless Feature 12 (0.25).
    expect(result.get(1)?.progress).toBeCloseTo(0.25)
    expect(result.get(1)?.sumEffort).toBe(8)
    expect(result.get(12)).toEqual({ progress: 0.25, sumEffort: undefined })
  })
})
