// Soft colours like sticky notes, in light and dark. Work items have no colour of
// their own in Azure DevOps, so each bar's colour is kept in the browser.
export const planColours = {
  yellow: { label: 'Yellow', bar: 'bg-[#fdf2a6] border-[#e9d86a] dark:bg-[#4f4a22] dark:border-[#6e6630]' },
  blue: { label: 'Blue', bar: 'bg-[#cddcfb] border-[#9fb9ef] dark:bg-[#26375a] dark:border-[#38507f]' },
  red: { label: 'Red', bar: 'bg-[#fbcdd0] border-[#efa1a7] dark:bg-[#5a2a2e] dark:border-[#7d3a40]' },
  green: { label: 'Green', bar: 'bg-[#ccefcd] border-[#99d89b] dark:bg-[#264a2b] dark:border-[#356a3c]' },
  purple: { label: 'Purple', bar: 'bg-[#e2d3fb] border-[#c3a8f0] dark:bg-[#3d2f5e] dark:border-[#56427f]' },
  orange: { label: 'Orange', bar: 'bg-[#fddcb8] border-[#f2b77a] dark:bg-[#5a3c20] dark:border-[#7d532c]' },
  teal: { label: 'Teal', bar: 'bg-[#c3ede6] border-[#8fd5c9] dark:bg-[#1f4a45] dark:border-[#2c6861]' },
  grey: { label: 'Grey', bar: 'bg-[#e6e6ea] border-[#c9c9d0] dark:bg-[#36373e] dark:border-[#4b4c55]' },
} as const

export type PlanColour = keyof typeof planColours

export const colourNames = Object.keys(planColours) as PlanColour[]

export const isPlanColour = (value: unknown): value is PlanColour => typeof value === 'string' && value in planColours

// Until one is picked, an item takes its type's colour from the backlog: Epics
// orange, Features purple (David, 2026-12-16).
export const defaultColour = (type: string): PlanColour => (type === 'Epic' ? 'orange' : 'purple')
