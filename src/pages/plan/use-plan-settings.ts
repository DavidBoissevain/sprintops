import { useState } from 'react'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { defaultColour, type PlanColour } from './plan-colours.ts'
import { loadColours, loadZoom, saveColours, saveZoom } from './plan-storage.ts'

// The zoom and colours, which the plan keeps in this browser for all teams. App keeps
// the snap, which is chosen on the Settings page, and each team's rows and shares
// (`usePlanLayout`).
export function usePlanSettings() {
  const [zoom, setZoom] = useState(loadZoom)
  const [colours, setColours] = useState(loadColours)

  const colourOf = (node: BacklogNode): PlanColour => colours[node.id] ?? defaultColour(node.type)

  function changeZoom(next: number) {
    setZoom(next)
    saveZoom(next)
  }

  function changeColours(ids: number[], colour: PlanColour) {
    const next = { ...colours, ...Object.fromEntries(ids.map((id) => [id, colour])) }
    setColours(next)
    saveColours(next)
  }

  return { zoom, colourOf, changeZoom, changeColours }
}
