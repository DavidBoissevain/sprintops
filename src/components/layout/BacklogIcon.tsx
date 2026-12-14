import { createLucideIcon } from 'lucide-react'

// Azure DevOps' backlog glyph drawn on lucide's 24px grid: three right-aligned lines, the middle one longest.
export const BacklogIcon = createLucideIcon('backlog', [
  ['path', { d: 'M21 6H7', key: 'top' }],
  ['path', { d: 'M21 12H3', key: 'middle' }],
  ['path', { d: 'M21 18H9', key: 'bottom' }],
])
