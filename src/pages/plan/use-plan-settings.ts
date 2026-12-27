import { useState } from 'react'
import { loadZoom, saveZoom } from './plan-storage.ts'

// The zoom, which is your own: this browser keeps it for all teams. App keeps the snap,
// which is chosen on the Settings page, and each team's layout (`usePlanLayout`).
export function usePlanSettings() {
  const [zoom, setZoom] = useState(loadZoom)

  function changeZoom(next: number) {
    setZoom(next)
    saveZoom(next)
  }

  return { zoom, changeZoom }
}
