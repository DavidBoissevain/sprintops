import { useState } from 'react'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { defaultColour, type PlanColour } from './plan-colours.ts'
import type { Allocation, Snap } from './plan-layout.ts'
import { loadAllocations, loadColours, loadRows, loadSnap, saveAllocations, saveColours, saveRows, saveSnap } from './plan-storage.ts'

// What the plan keeps in this browser: the snap, and per team each bar's row and
// share per sprint; colours are kept for all teams.
export function usePlanSettings(team: string) {
  const [snap, setSnap] = useState(loadSnap)
  const [rows, setRows] = useState(() => loadRows(team))
  const [allocations, setAllocations] = useState(() => loadAllocations(team))
  const [colours, setColours] = useState(loadColours)

  const colourOf = (node: BacklogNode): PlanColour => colours[node.id] ?? defaultColour(node.type)

  function changeSnap(next: Snap) {
    setSnap(next)
    saveSnap(next)
  }

  function changeRows(next: Record<number, number>) {
    setRows(next)
    saveRows(team, next)
  }

  function changeAllocations(next: Record<number, Allocation>) {
    setAllocations(next)
    saveAllocations(team, next)
  }

  function changeColour(id: number, colour: PlanColour) {
    const next = { ...colours, [id]: colour }
    setColours(next)
    saveColours(next)
  }

  function changePercent(id: number, key: string, percent: number | undefined) {
    const { [key]: _, ...rest } = allocations[id] ?? {}
    changeAllocations({
      ...allocations,
      [id]: percent === undefined ? rest : { ...rest, [key]: percent },
    })
  }

  return { snap, rows, allocations, colourOf, changeSnap, changeRows, changeAllocations, changeColour, changePercent }
}

export type PlanSettings = ReturnType<typeof usePlanSettings>
