import { isBarLook, isPlanColour, type BarLook, type PlanColour } from './plan-colours.ts'
import type { Allocation, Snap } from './plan-layout.ts'
import { clampZoom } from './plan-zoom.ts'

// What the delivery plan keeps in this browser: the zoom, snap, look of the bars,
// whether percentages show and whether the tray is collapsed, and outside Azure DevOps also the rows, percentages, colours and milestone plan. Inside it the team shares
// those (`plan-store.ts`, D100), and what is here only fills a team's first shared plan.
// Item ids are unique across the organization; rows and percentages are per team, as
// each team plans its own time.
const keys = {
  allocations: 'sprintops.plan-allocation',
  rows: 'sprintops.plan-rows',
  colours: 'sprintops.plan-colours',
  milestones: 'sprintops.plan-milestones',
  snap: 'sprintops.plan-snap',
  barLook: 'sprintops.plan-bar-look',
  zoom: 'sprintops.plan-zoom',
  showPercentages: 'sprintops.plan-percentages',
  trayCollapsed: 'sprintops.plan-tray-collapsed',
}

// "Project/Team", from the client's `teamKey`.
export const teamKeyOf = (teamKey: readonly [string, string]) => teamKey.join('/')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function read(key: string): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    return isRecord(saved) ? saved : {}
  } catch {
    return {}
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage is unavailable, so the change isn't kept.
  }
}

// Entries keyed by item id whose value passes `valid`.
function byItem<T>(value: unknown, valid: (entry: unknown) => entry is T): Record<number, T> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, T] => /^\d+$/.test(entry[0]) && valid(entry[1])))
}

const isPercent = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
// Far more rows than a real plan has. A huge one would hang the layout: past 2^53, adding 1
// to find a free row gives the same number.
const maxRow = 10_000
const isRow = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maxRow
const isAllocation = (value: unknown): value is Allocation =>
  isRecord(value) && Object.entries(value).every(([key, percent]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && isPercent(percent))

// Also for the shared plan, which anyone with the extension can write.
export const parseAllocations = (value: unknown) => byItem(value, isAllocation)
export const parseRows = (value: unknown) => byItem(value, isRow)
export const parseColours = (value: unknown): Record<number, PlanColour> => byItem(value, isPlanColour)

const loadTeam = (key: string, team: string) => read(key)[team]
const saveTeam = (key: string, team: string, value: unknown) => write(key, { ...read(key), [team]: value })

export const loadAllocations = (team: string) => parseAllocations(loadTeam(keys.allocations, team))
export const saveAllocations = (team: string, allocations: Record<number, Allocation>) => saveTeam(keys.allocations, team, allocations)

export const loadRows = (team: string) => parseRows(loadTeam(keys.rows, team))
export const saveRows = (team: string, rows: Record<number, number>) => saveTeam(keys.rows, team, rows)

export const loadColours = () => parseColours(read(keys.colours))
export const saveColours = (colours: Record<number, PlanColour>) => write(keys.colours, colours)

// The id of the Delivery Plan whose milestones the team's plan shows; null when
// "Don't show milestones" was picked, undefined when nothing was picked here.
export function loadMilestonePlan(team: string): string | null | undefined {
  const id = read(keys.milestones)[team]
  return id === null ? null : typeof id === 'string' && id ? id : undefined
}

export function saveMilestonePlan(team: string, id: string | null) {
  saveTeam(keys.milestones, team, id)
}

export function loadSnap(): Snap {
  try {
    return localStorage.getItem(keys.snap) === 'day' ? 'day' : 'sprint'
  } catch {
    return 'sprint'
  }
}

export function saveSnap(snap: Snap) {
  try {
    localStorage.setItem(keys.snap, snap)
  } catch {
    // Storage is unavailable, so the choice lasts until the page reloads.
  }
}

export function loadBarLook(): BarLook {
  try {
    const saved = localStorage.getItem(keys.barLook)
    return isBarLook(saved) ? saved : 'subtle'
  } catch {
    return 'subtle'
  }
}

export function saveBarLook(look: BarLook) {
  try {
    localStorage.setItem(keys.barLook, look)
  } catch {
    // Storage is unavailable, so the choice lasts until the page reloads.
  }
}

export function loadZoom(): number {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keys.zoom) ?? 'null')
    return typeof saved === 'number' && Number.isFinite(saved) ? clampZoom(saved) : 1
  } catch {
    return 1
  }
}

export const saveZoom = (zoom: number) => write(keys.zoom, zoom)

export function loadShowPercentages(): boolean {
  try {
    return localStorage.getItem(keys.showPercentages) !== 'false'
  } catch {
    return true
  }
}

export const saveShowPercentages = (show: boolean) => write(keys.showPercentages, show)

export function loadTrayCollapsed(): boolean {
  try {
    return localStorage.getItem(keys.trayCollapsed) === 'true'
  } catch {
    return false
  }
}

export const saveTrayCollapsed = (collapsed: boolean) => write(keys.trayCollapsed, collapsed)
