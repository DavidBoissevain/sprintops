import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { StartDrag } from './use-pointer-drag.ts'

// Drag the empty plan to pan it, like a board. Bars, flags and buttons keep
// their own drags and clicks; touch already pans natively.
export function usePan(scroller: RefObject<HTMLDivElement | null>, startDrag: StartDrag) {
  // Panning keeps the normal cursor, unlike dragging a bar or a flag.
  const [panning, setPanning] = useState(false)

  function pan(event: ReactPointerEvent) {
    const element = scroller.current
    if (!element || event.button !== 0 || event.defaultPrevented || event.pointerType === 'touch') return
    if ((event.target as Element).closest('button, a, input, textarea, [role="button"]')) return
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    }
    setPanning(true)
    startDrag(event, {
      move(pointer) {
        element.scrollLeft = start.left - (pointer.clientX - start.x)
        element.scrollTop = start.top - (pointer.clientY - start.y)
      },
      end: () => setPanning(false),
      click: () => setPanning(false),
      cancel: () => setPanning(false),
    })
  }

  return { panning, pan }
}
