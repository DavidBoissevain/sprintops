import { useState } from 'react'
import type { Allocation } from './plan-layout.ts'
import { loadAllocations, loadRows, saveAllocations, saveRows } from './plan-storage.ts'

// The rows and shares as they were before a drop, which an undo puts back (D98). It has
// every row, but only the shares of the bars the drop moved: undefined for a bar without any.
export interface PlanLayoutBefore {
  team: string
  rows: Record<number, number>
  allocations: Record<number, Allocation | undefined>
}

const load = (team: string) => ({ team, rows: loadRows(team), allocations: loadAllocations(team) })

function withShares(allocations: Record<number, Allocation>, before: PlanLayoutBefore['allocations']): Record<number, Allocation> {
  const merged = { ...allocations, ...before }
  return Object.fromEntries(Object.entries(merged).filter((entry): entry is [string, Allocation] => entry[1] !== undefined))
}

// Each bar's row and share per sprint, kept in this browser per team. App holds them,
// so Ctrl+Z puts them back from any page.
export function usePlanLayout(team: string) {
  const [layout, setLayout] = useState(() => load(team))
  if (layout.team !== team) setLayout(load(team))
  const { rows, allocations } = layout

  function changeRows(next: Record<number, number>) {
    setLayout((current) => (current.team === team ? { ...current, rows: next } : current))
    saveRows(team, next)
  }

  function changeAllocations(next: Record<number, Allocation>) {
    setLayout((current) => (current.team === team ? { ...current, allocations: next } : current))
    saveAllocations(team, next)
  }

  function changePercent(id: number, key: string, percent: number | undefined) {
    const { [key]: _, ...rest } = allocations[id] ?? {}
    changeAllocations({
      ...allocations,
      [id]: percent === undefined ? rest : { ...rest, [key]: percent },
    })
  }

  // Works from the current state and storage, not from this render, as undos can follow
  // each other before the next one.
  function restore(before: PlanLayoutBefore) {
    setLayout((current) =>
      current.team === before.team ? { ...current, rows: before.rows, allocations: withShares(current.allocations, before.allocations) } : current,
    )
    saveRows(before.team, before.rows)
    saveAllocations(before.team, withShares(loadAllocations(before.team), before.allocations))
  }

  return { team, rows, allocations, changeRows, changeAllocations, changePercent, restore }
}

export type PlanLayout = ReturnType<typeof usePlanLayout>
