import { describe, expect, it } from 'vitest'
import {
  availableColumns,
  columnCatalogue,
  defaultColumnSettings,
  gridTemplate,
  moveColumn,
  parseColumnSettings,
  resetColumnWidth,
  resizeColumn,
  rollups,
  shownColumns,
  titleId,
  toggleColumn,
} from '../../../../pages/backlog/table/backlog-columns.ts'
import { buildTree, type BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'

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

  it('keeps the columns of settings saved before widths existed', () => {
    const parsed = parseColumnSettings({ order: ['tags', 'state'], shown: ['state'] })

    expect(parsed.shown).toEqual(['state'])
    expect(parsed.order.slice(0, 2)).toEqual(['tags', 'state'])
    expect(parsed.widths).toEqual({})
  })

  it('keeps known widths, clamped, and drops the rest', () => {
    const parsed = parseColumnSettings({
      order: [],
      shown: [],
      widths: { state: 9.1, tags: 1, title: 100, gone: 8, effort: 'wide', id: Number.NaN },
    })

    expect(parsed.widths).toEqual({ state: 9, tags: 3, title: 48 })
    expect(parseColumnSettings({ order: [], shown: [], widths: [4] }).widths).toEqual({})
  })

  it('toggles and moves columns', () => {
    const settings = { order: ['state', 'assignedTo', 'effort'], shown: ['state'], widths: {} }

    expect(toggleColumn(settings, 'effort').shown).toEqual(['state', 'effort'])
    expect(toggleColumn(settings, 'state').shown).toEqual([])
    expect(moveColumn(settings, 'effort', 'state', 'top').order).toEqual(['effort', 'state', 'assignedTo'])
    expect(moveColumn(settings, 'state', 'effort', 'bottom').order).toEqual(['assignedTo', 'effort', 'state'])
    expect(moveColumn(settings, 'state', 'state', 'top')).toBe(settings)
  })
})

describe('column widths', () => {
  const settings = { order: ['state', 'effort'], shown: ['state', 'effort'], widths: {} }
  const columns = availableColumns(columnCatalogue(effort), names([...systemFields, effort], [[effort, 'Effort']]))

  it('clamps and rounds resized widths', () => {
    expect(resizeColumn(settings, 'state', 12.3).widths).toEqual({ state: 12.25 })
    expect(resizeColumn(settings, 'state', 1).widths).toEqual({ state: 3 })
    expect(resizeColumn(settings, titleId, 5).widths).toEqual({ title: 12 })
    expect(resizeColumn(settings, 'state', 99).widths).toEqual({ state: 48 })
  })

  it('resets one width', () => {
    const resized = resizeColumn(resizeColumn(settings, 'state', 12), titleId, 30)

    expect(resetColumnWidth(resized, 'state').widths).toEqual({ title: 30 })
    expect(resetColumnWidth(settings, 'state')).toBe(settings)
  })

  it('draws saved widths and the catalogue width otherwise', () => {
    const shown = shownColumns(columns, resizeColumn(settings, 'state', 12))

    expect(shown.map((column) => column.width)).toEqual([12, 5])
  })

  it('keeps Title flexible until it has a width', () => {
    const shown = shownColumns(columns, settings)

    expect(gridTemplate(shown)).toBe('minmax(18rem, 1fr) 8rem 5rem 2.5rem')
    expect(gridTemplate(shown, 30)).toBe('30rem 8rem 5rem minmax(2.5rem, 1fr)')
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
    const result = rollups(tree, [effort])

    expect(result.get(11)).toEqual({ progress: 0.25, sums: { [effort]: 8 } })
    // Leaves 111 (0.5), 112 (0) and the childless Feature 12 (0.25).
    expect(result.get(1)?.progress).toBeCloseTo(0.25)
    expect(result.get(1)?.sums[effort]).toBe(8)
    expect(result.get(12)).toEqual({ progress: 0.25, sums: { [effort]: undefined } })
  })

  it('counts the states of other processes by their category', () => {
    const tree = buildTree(
      [item(1, 'Epic', 'New'), item(11, 'User Story', 'Active'), item(12, 'User Story', 'New')],
      [
        { parent: 1, child: 11 },
        { parent: 1, child: 12 },
      ],
      ['Epic', 'User Story'],
    )

    expect(rollups(tree, [], { New: 'Proposed', Active: 'InProgress' }).get(1)?.progress).toBe(0.25)
  })
})
