// Preset 5 from design/plan-bar-options.html at 60% fill (David, 2026-12-16):
// the colour mixed 60% with the page, no border, a faint light line along the
// top edge, and the title in a deep shade of the same colour. Each colour sets
// --plan; the look is shared. Work items have no colour of their own in Azure
// DevOps, so each bar's colour is kept in the browser.
const surface =
  '[--plan-fill:color-mix(in_oklch,var(--plan)_60%,var(--background))] bg-[color:var(--plan-fill)] text-[color:color-mix(in_oklch,var(--plan)_48%,black)] dark:text-[color:color-mix(in_oklch,var(--plan)_30%,white)] inset-shadow-[0_1px_0_rgb(255_255_255/35%)]'

export const planColours = {
  yellow: { label: 'Yellow', bar: `${surface} [--plan:#e5ac00]` },
  blue: { label: 'Blue', bar: `${surface} [--plan:#2f6fe4]` },
  red: { label: 'Red', bar: `${surface} [--plan:#dc3a3a]` },
  green: { label: 'Green', bar: `${surface} [--plan:#1f9d4f]` },
  purple: { label: 'Purple', bar: `${surface} [--plan:#8a46b8]` },
  orange: { label: 'Orange', bar: `${surface} [--plan:#e8700c]` },
  teal: { label: 'Teal', bar: `${surface} [--plan:#0f9488]` },
  grey: { label: 'Grey', bar: `${surface} [--plan:#6b6e78]` },
} as const

// A bar or tray chip goes a shade darker under the pointer, and stays so while
// its menu is open.
export const planHover =
  'hover:bg-[color:color-mix(in_oklch,var(--plan-fill)_94%,black)] data-popup-open:bg-[color:color-mix(in_oklch,var(--plan-fill)_94%,black)]'

export type PlanColour = keyof typeof planColours

export const colourNames = Object.keys(planColours) as PlanColour[]

export const isPlanColour = (value: unknown): value is PlanColour => typeof value === 'string' && value in planColours

// Until one is picked, an item takes its type's colour from the backlog: Epics
// orange, Features purple (David, 2026-12-16).
export const defaultColour = (type: string): PlanColour => (type === 'Epic' ? 'orange' : 'purple')
