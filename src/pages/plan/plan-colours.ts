// The colours of bars and tray chips. Work items have no colour of their own in Azure
// DevOps, so each bar's colour is kept with the team's plan. --plan-solid is --plan, darkened
// where needed so white text on it reads well (at least 4.5:1).
export const planColours = {
  yellow: { label: 'Yellow', plan: '[--plan:#c9981f] [--plan-solid:#926e16]' },
  blue: { label: 'Blue', plan: '[--plan:#4470c4] [--plan-solid:#4470c4]' },
  red: { label: 'Red', plan: '[--plan:#c2504d] [--plan-solid:#be4e4b]' },
  green: { label: 'Green', plan: '[--plan:#41895f] [--plan-solid:#3d8059]' },
  purple: { label: 'Purple', plan: '[--plan:#7f5aa8] [--plan-solid:#7f5aa8]' },
  orange: { label: 'Orange', plan: '[--plan:#cc7435] [--plan-solid:#aa612c]' },
  teal: { label: 'Teal', plan: '[--plan:#2f8a86] [--plan-solid:#2b7f7c]' },
  grey: { label: 'Grey', plan: '[--plan:#6f727c] [--plan-solid:#6f727c]' },
} as const

// How much of an item's colour its bar and tray chip show, chosen on the Settings page (D102).
export type BarLook = 'subtle' | 'medium' | 'strong'

interface LookClasses {
  card: string
  // Important, because the type's own icon colour is.
  icon: string
  // A sprint's percentage. Without classes it has its own muted colour.
  percent?: string
  // The grips at the edges, shown under the pointer.
  grip: string
}

// Every card lifts under the pointer, and stays so while its menu is open.
export const planLooks: Record<BarLook, LookClasses> = {
  // A white card with an edge in the item's colour, laid over the left border (D94).
  subtle: {
    card: "rounded-[4px] border border-input bg-card text-card-foreground shadow-xs hover:shadow-md data-popup-open:shadow-md before:absolute before:-inset-y-px before:-left-px before:w-1 before:rounded-l-[4px] before:bg-(--plan) before:content-['']",
    icon: 'text-(--plan)!',
    grip: 'bg-foreground/25',
  },
  // A tint with its text in a dark shade of the colour, or a light one in dark mode.
  // Mixed with the card's colour, so it is opaque and no milestone line shows through.
  medium: {
    card: 'rounded-[4px] border border-transparent bg-[color-mix(in_oklab,var(--plan)_20%,var(--card))] text-[color-mix(in_oklab,var(--plan)_52%,black)] hover:shadow-md data-popup-open:shadow-md dark:bg-[color-mix(in_oklab,var(--plan)_30%,var(--card))] dark:text-[color-mix(in_oklab,var(--plan)_38%,white)]',
    icon: 'text-current!',
    percent: 'text-current hover:bg-current/15 hover:text-current',
    grip: 'bg-current/30',
  },
  // Filled with the colour. The tray's search highlight darkens it, so white text stays readable.
  strong: {
    card: 'rounded-[4px] border border-transparent bg-(--plan-solid) text-white hover:shadow-md data-popup-open:shadow-md [&_mark]:bg-black/30',
    icon: 'text-current!',
    percent: 'text-current hover:bg-black/20 hover:text-current',
    grip: 'bg-current/60',
  },
}

export const isBarLook = (value: unknown): value is BarLook => typeof value === 'string' && Object.hasOwn(planLooks, value)

export type PlanColour = keyof typeof planColours

export const colourNames = Object.keys(planColours) as PlanColour[]

export const isPlanColour = (value: unknown): value is PlanColour => typeof value === 'string' && value in planColours

// Until one is picked, an item takes its type's colour from the backlog: Epics
// orange, Features purple (David, 2026-12-16).
export const defaultColour = (type: string): PlanColour => (type === 'Epic' ? 'orange' : 'purple')
