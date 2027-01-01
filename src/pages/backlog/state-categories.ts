import { createContext } from 'react'
import type { StateCategories } from '../../lib/presentation.ts'

// The categories of the team's states, from the backlog. App sets it once, so every
// state icon can use it without passing it down. Empty until the backlog has loaded.
export const StateCategoriesContext = createContext<StateCategories>({})
