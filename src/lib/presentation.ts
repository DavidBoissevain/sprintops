// Azure DevOps names people as "Last, First", sometimes with a suffix like "van der".
export function initials(displayName: string) {
  const [surname, given] = displayName.split(',', 2).map((part) => part.trim())
  const words = given ? [given, surname] : displayName.trim().split(/\s+/)
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words
  return letters.map((word) => word?.[0] ?? '').join('').toUpperCase()
}

// "de Vries, Lotte" reads as "Lotte de Vries". Names without a comma stay as they are.
export function firstNameFirst(displayName: string) {
  const parts = displayName.split(',').map((part) => part.trim())
  return parts.length === 2 && parts[0] && parts[1] ? `${parts[1]} ${parts[0]}` : displayName
}

// State name to its category in Azure DevOps, such as Closed to Completed.
export type StateCategories = Record<string, string>

// States with a fixed place. Approved and Resolved are finer than their category:
// Approved is Proposed, as New is, and Resolved is InProgress on some types.
const stateProgress: Record<string, number> = {
  Approved: 0.25,
  Committed: 0.5,
  'In Progress': 0.5,
  Resolved: 0.75,
  Done: 1,
}

const categoryProgress: Record<string, number> = {
  Proposed: 0,
  InProgress: 0.5,
  Resolved: 0.75,
  Completed: 1,
}

// How far through its workflow an item is, from 0 to 1. Any state without a fixed
// place goes by its category, so every process works, custom states included (D106).
export const progressOf = (state: string, categories: StateCategories = {}) => stateProgress[state] ?? categoryProgress[categories[state]] ?? 0

export function formatDate(iso: string, now = new Date()) {
  const date = new Date(iso)
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year })
}

// In UTC, because Azure DevOps stores sprint dates as midnight UTC.
const sprintDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export const formatSprintDates = (start: string, finish: string) =>
  `${sprintDate.format(new Date(start))} – ${sprintDate.format(new Date(finish))}`
