import { progressOf } from '../../../lib/presentation.ts'
import type { BacklogNode } from '../backlog-tree.ts'

export type ColumnKind = 'state' | 'person' | 'number' | 'iteration' | 'tags' | 'text' | 'date' | 'progress' | 'id'

export interface Column {
  id: string
  label: string
  // The Azure DevOps field behind the column. The column is hidden when the
  // team's backlog types don't have it. Rollups read it from the leaves.
  field: string
  kind: ColumnKind
  // In rem.
  width: number
  rollup?: 'progress' | 'sumEffort'
}

export interface ColumnSettings {
  order: string[]
  shown: string[]
  // Dragged widths in rem, by column id and `titleId`. A column without one
  // keeps its catalogue width, and Title stays flexible (D57).
  widths: Record<string, number>
}

// Title is not in the catalogue, but its width is kept under this id.
export const titleId = 'title'

// In rem.
export const columnWidthLimits = { min: 3, titleMin: 12, max: 48 }

const storageKey = 'sprintops.backlog-columns'

// From the options page (D47). Title is not a column here: it is always first.
export function columnCatalogue(effortField: string): Column[] {
  return [
    { id: 'state', label: 'State', field: 'System.State', kind: 'state', width: 8 },
    { id: 'assignedTo', label: 'Assigned to', field: 'System.AssignedTo', kind: 'person', width: 10 },
    { id: 'effort', label: 'Effort', field: effortField, kind: 'number', width: 5 },
    { id: 'iteration', label: 'Iteration', field: 'System.IterationPath', kind: 'iteration', width: 7.5 },
    { id: 'tags', label: 'Tags', field: 'System.Tags', kind: 'tags', width: 10 },
    { id: 'id', label: 'ID', field: 'System.Id', kind: 'id', width: 4.5 },
    { id: 'areaPath', label: 'Area path', field: 'System.AreaPath', kind: 'text', width: 11 },
    { id: 'businessValue', label: 'Business value', field: 'Microsoft.VSTS.Common.BusinessValue', kind: 'number', width: 7 },
    { id: 'valueArea', label: 'Value area', field: 'Microsoft.VSTS.Common.ValueArea', kind: 'text', width: 6.5 },
    { id: 'targetDate', label: 'Target date', field: 'Microsoft.VSTS.Scheduling.TargetDate', kind: 'date', width: 6.5 },
    { id: 'progress', label: 'Progress', field: 'System.State', kind: 'progress', width: 7, rollup: 'progress' },
    { id: 'sumEffort', label: 'Sum of effort', field: effortField, kind: 'number', width: 7, rollup: 'sumEffort' },
    { id: 'boardColumn', label: 'Board column', field: 'System.BoardColumn', kind: 'text', width: 7.5 },
    { id: 'reason', label: 'Reason', field: 'System.Reason', kind: 'text', width: 11 },
    { id: 'createdDate', label: 'Created', field: 'System.CreatedDate', kind: 'date', width: 6 },
    { id: 'createdBy', label: 'Created by', field: 'System.CreatedBy', kind: 'person', width: 10 },
    { id: 'changedDate', label: 'Changed', field: 'System.ChangedDate', kind: 'date', width: 6 },
    { id: 'changedBy', label: 'Changed by', field: 'System.ChangedBy', kind: 'person', width: 10 },
  ]
}

const columnIds = columnCatalogue('').map((column) => column.id)

export const defaultColumnSettings: ColumnSettings = {
  order: columnIds,
  shown: ['state', 'assignedTo', 'effort', 'iteration', 'tags'],
  widths: {},
}

// Drops the columns whose field the team's backlog types lack (D52). Effort takes
// the field's own name, such as "Story Points" in an Agile project.
export function availableColumns(catalogue: Column[], fieldNames: Map<string, string>) {
  return catalogue
    .filter((column) => fieldNames.has(column.field))
    .map((column) => {
      if (column.id === 'effort') return { ...column, label: fieldNames.get(column.field) ?? column.label }
      if (column.id === 'sumEffort') return { ...column, label: `Sum of ${(fieldNames.get(column.field) ?? 'effort').toLowerCase()}` }
      return column
    })
}

// The columns to draw, in the saved order.
export function shownColumns(columns: Column[], settings: ColumnSettings) {
  const byId = new Map(columns.map((column) => [column.id, column]))
  return settings.order.flatMap((id) => {
    const column = byId.get(id)
    if (!column || !settings.shown.includes(id)) return []
    const width = settings.widths[id]
    return [width === undefined ? column : { ...column, width }]
  })
}

// Every available column in the saved order, for the columns menu.
export function orderedColumns(columns: Column[], settings: ColumnSettings) {
  const byId = new Map(columns.map((column) => [column.id, column]))
  return settings.order.flatMap((id) => byId.get(id) ?? [])
}

export function toggleColumn(settings: ColumnSettings, id: string): ColumnSettings {
  const shown = settings.shown.includes(id) ? settings.shown.filter((other) => other !== id) : [...settings.shown, id]
  return { ...settings, shown }
}

export function moveColumn(settings: ColumnSettings, id: string, targetId: string, edge: 'top' | 'bottom'): ColumnSettings {
  if (id === targetId) return settings
  const order = settings.order.filter((other) => other !== id)
  const index = order.indexOf(targetId)
  if (index === -1) return settings
  order.splice(edge === 'top' ? index : index + 1, 0, id)
  return { ...settings, order }
}

// Clamped to the limits and rounded to a quarter rem.
export function clampColumnWidth(id: string, width: number) {
  const min = id === titleId ? columnWidthLimits.titleMin : columnWidthLimits.min
  return Math.round(Math.min(columnWidthLimits.max, Math.max(min, width)) * 4) / 4
}

export function resizeColumn(settings: ColumnSettings, id: string, width: number): ColumnSettings {
  return { ...settings, widths: { ...settings.widths, [id]: clampColumnWidth(id, width) } }
}

// Back to the catalogue width, or a flexible Title.
export function resetColumnWidth(settings: ColumnSettings, id: string): ColumnSettings {
  if (!(id in settings.widths)) return settings
  return { ...settings, widths: Object.fromEntries(Object.entries(settings.widths).filter(([other]) => other !== id)) }
}

function parseWidths(saved: unknown): Record<string, number> {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(
    Object.entries(saved)
      .filter(([id, width]) => (id === titleId || columnIds.includes(id)) && typeof width === 'number' && Number.isFinite(width))
      .map(([id, width]) => [id, clampColumnWidth(id, width as number)]),
  )
}

// Unknown ids are dropped, and columns added to the catalogue later start hidden.
export function parseColumnSettings(saved: unknown): ColumnSettings {
  if (!saved || typeof saved !== 'object' || !('order' in saved) || !('shown' in saved)) return defaultColumnSettings
  const { order, shown } = saved
  if (!Array.isArray(order) || !Array.isArray(shown)) return defaultColumnSettings

  const known = (ids: unknown[]) => [...new Set(ids.filter((id): id is string => typeof id === 'string' && columnIds.includes(id)))]
  const savedOrder = known(order)
  return {
    order: [...savedOrder, ...columnIds.filter((id) => !savedOrder.includes(id))],
    shown: known(shown),
    widths: parseWidths('widths' in saved ? saved.widths : undefined),
  }
}

// Kept in this browser for all teams (D51).
export function loadColumnSettings(): ColumnSettings {
  try {
    return parseColumnSettings(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
  } catch {
    return defaultColumnSettings
  }
}

export function saveColumnSettings(settings: ColumnSettings) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings))
  } catch {
    // Storage is unavailable, so the columns last until the page reloads.
  }
}

export interface Rollup {
  progress: number
  sumEffort?: number
}

// Worked out from the leaves of each item: the average state progress, and the
// total effort. A leaf counts itself.
export function rollups(tree: BacklogNode[], effortField: string) {
  const result = new Map<number, Rollup>()

  function visit(node: BacklogNode): { progress: number; leaves: number; effort?: number } {
    if (node.children.length === 0) {
      const effort = node.fields[effortField]
      const own = { progress: progressOf(node.state), leaves: 1, effort: typeof effort === 'number' ? effort : undefined }
      result.set(node.id, { progress: own.progress, sumEffort: own.effort })
      return own
    }

    let progress = 0
    let leaves = 0
    let effort: number | undefined
    for (const child of node.children) {
      const sub = visit(child)
      progress += sub.progress * sub.leaves
      leaves += sub.leaves
      if (sub.effort !== undefined) effort = (effort ?? 0) + sub.effort
    }
    result.set(node.id, { progress: progress / leaves, sumEffort: effort })
    return { progress: progress / leaves, leaves, effort }
  }

  tree.forEach(visit)
  return result
}

// Left and right padding of a row, in rem.
export const sidePadding = 0.75

// The grid shared by the header and the rows: title, the columns, then an empty
// end track. A flexible Title takes the space left over; once Title has a width,
// the end track takes it, so the rows still reach the right edge.
export const gridTemplate = (columns: Column[], titleWidth?: number) =>
  [
    titleWidth === undefined ? 'minmax(18rem, 1fr)' : `${titleWidth}rem`,
    ...columns.map((column) => `${column.width}rem`),
    titleWidth === undefined ? '2.5rem' : 'minmax(2.5rem, 1fr)',
  ].join(' ')
