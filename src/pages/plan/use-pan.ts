import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { StartDrag } from './use-pointer-drag.ts'

const wheelButton = 1

// Hold the scroll wheel and drag to pan the plan, from anywhere on it (D97). Goes on
// the capture phase, so it also works from a bar's title and edges, which keep their
// presses to themselves. Touch already pans natively.
export function usePan(scroller: RefObject<HTMLDivElement | null>, startDrag: StartDrag) {
  // Panning keeps the normal cursor, unlike dragging a bar or a flag.
  const [panning, setPanning] = useState(false)

  function pan(event: ReactPointerEvent) {
    const element = scroller.current
    // A bar's menus are in a portal: React sends their events here too.
    if (!element || event.button !== wheelButton || !element.contains(event.target as Node)) return
    event.stopPropagation()
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    }
    setPanning(true)
    // It also prevents the press's default, the browser's own wheel-button scrolling.
    startDrag(
      event,
      {
        move(pointer) {
          element.scrollLeft = start.left - (pointer.clientX - start.x)
          element.scrollTop = start.top - (pointer.clientY - start.y)
        },
        end: () => setPanning(false),
        click: () => setPanning(false),
        cancel: () => setPanning(false),
      },
      wheelButton,
    )
  }

  return { panning, pan }
}
