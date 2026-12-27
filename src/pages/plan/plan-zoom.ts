import { baseColumnWidth } from './plan-geometry.ts'

// How wide the sprints are drawn, where 1 is the normal width (D93). The
// buttons go through these; Ctrl+scroll also stops in between.
export const zoomLevels = [0.35, 0.5, 0.75, 1, 1.25, 1.5, 2]
const minZoom = zoomLevels[0]
const maxZoom = zoomLevels[zoomLevels.length - 1]

export const clampZoom = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom))

export const columnWidthAt = (zoom: number) => Math.round(baseColumnWidth * zoom)

// Closer to a level than this counts as being on it.
const levelMargin = 0.01

// The next level in or out, or nothing at the last one.
export function stepZoom(zoom: number, direction: 'in' | 'out') {
  return direction === 'in'
    ? zoomLevels.find((level) => level > zoom + levelMargin)
    : zoomLevels.findLast((level) => level < zoom - levelMargin)
}

// Browsers report scrolling in pixels, lines or pages (`WheelEvent.deltaMode`).
const pixelsPerDelta = [1, 16, 800]
const maxWheelStep = 50
const wheelSpeed = 0.005

// The zoom after scrolling: up zooms in. One notch of a mouse wheel counts for at
// most `maxWheelStep`, so a trackpad pinch, with far smaller steps, isn't slow.
export function wheelZoom(zoom: number, deltaY: number, deltaMode = 0) {
  const pixels = deltaY * (pixelsPerDelta[deltaMode] ?? 1)
  return clampZoom(zoom * Math.exp(-Math.min(maxWheelStep, Math.max(-maxWheelStep, pixels)) * wheelSpeed))
}

// Where to scroll so what is `offset` pixels from the left of the view stays there
// when the sprints go from `before` to `after` pixels wide.
export const scrollAfterZoom = (scrollLeft: number, offset: number, before: number, after: number) =>
  ((scrollLeft + offset) * after) / before - offset
