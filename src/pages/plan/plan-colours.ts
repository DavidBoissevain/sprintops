// Option A from design/plan-bar-restyle-options.html (D94): a white card with an
// edge and icon in the item's colour. Each colour sets --plan. Work items have no
// colour of their own in Azure DevOps, so each bar's colour is kept with the team's plan.
export const planColours = {
  yellow: { label: 'Yellow', plan: '[--plan:#c9981f]' },
  blue: { label: 'Blue', plan: '[--plan:#4470c4]' },
  red: { label: 'Red', plan: '[--plan:#c2504d]' },
  green: { label: 'Green', plan: '[--plan:#41895f]' },
  purple: { label: 'Purple', plan: '[--plan:#7f5aa8]' },
  orange: { label: 'Orange', plan: '[--plan:#cc7435]' },
  teal: { label: 'Teal', plan: '[--plan:#2f8a86]' },
  grey: { label: 'Grey', plan: '[--plan:#6f727c]' },
} as const

// The card of a bar or tray chip, with its edge laid over the left border. It
// lifts under the pointer, and stays so while its menu is open.
export const planCard =
  "rounded-[4px] border border-input bg-card text-card-foreground shadow-xs hover:shadow-md data-popup-open:shadow-md before:absolute before:-inset-y-px before:-left-px before:w-1 before:rounded-l-[4px] before:bg-(--plan) before:content-['']"

// Important, because the type's own icon colour is.
export const planIcon = 'text-(--plan)!'

export type PlanColour = keyof typeof planColours

export const colourNames = Object.keys(planColours) as PlanColour[]

export const isPlanColour = (value: unknown): value is PlanColour => typeof value === 'string' && value in planColours

// Until one is picked, an item takes its type's colour from the backlog: Epics
// orange, Features purple (David, 2026-12-16).
export const defaultColour = (type: string): PlanColour => (type === 'Epic' ? 'orange' : 'purple')
