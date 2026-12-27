import { useState } from 'react'
import { loadShowPercentages, loadZoom, saveShowPercentages, saveZoom } from './plan-storage.ts'

// The zoom and whether percentages show (D103), which are your own: this browser keeps
// them for all teams. App keeps the snap and the look of the bars, which are chosen on
// the Settings page, and each team's layout (`usePlanLayout`).
export function usePlanSettings() {
  const [zoom, setZoom] = useState(loadZoom)
  const [showPercentages, setShowPercentages] = useState(loadShowPercentages)

  function changeZoom(next: number) {
    setZoom(next)
    saveZoom(next)
  }

  function changeShowPercentages(next: boolean) {
    setShowPercentages(next)
    saveShowPercentages(next)
  }

  return { zoom, changeZoom, showPercentages, changeShowPercentages }
}
