import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { isUndoKey } from '../backlog/undo/undo.ts'

const dragThreshold = 4
const scrollEdge = 48
const scrollStep = 18

// Scrolls the plan while the pointer is near its edge.
export function autoScroll(element: HTMLElement, event: PointerEvent) {
  const rect = element.getBoundingClientRect()
  if (event.clientX > rect.right - scrollEdge) element.scrollLeft += scrollStep
  else if (event.clientX < rect.left + scrollEdge) element.scrollLeft -= scrollStep
  if (event.clientY > rect.bottom - scrollEdge && event.clientY < rect.bottom) element.scrollTop += scrollStep
  else if (event.clientY < rect.top + scrollEdge && event.clientY > rect.top) element.scrollTop -= scrollStep
}

export interface DragSession {
  // Called on every move once the pointer has moved past the threshold.
  move: (event: PointerEvent) => void
  end: (event: PointerEvent) => void
  // Released without moving.
  click?: () => void
  // Escape, or the browser took the pointer away.
  cancel?: () => void
}

// One pointer drag at a time, followed on the window so it keeps going over
// other elements. Native HTML5 drag (Pragmatic) can't show a live snapped
// preview or resize, so the plan uses pointer events, as column resizing does.
// `button` is the mouse button that drags: 0 is the left one, 1 the wheel.
export function usePointerDrag(onActiveChange?: (active: boolean) => void) {
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  return useCallback(
    (event: ReactPointerEvent, session: DragSession, button = 0) => {
      if (event.button !== button || stop.current) return
      event.preventDefault()
      const startX = event.clientX
      const startY = event.clientY
      let moved = false

      const move = (next: PointerEvent) => {
        if (!moved) {
          if (Math.hypot(next.clientX - startX, next.clientY - startY) < dragThreshold) return
          moved = true
          onActiveChange?.(true)
        }
        session.move(next)
      }
      const finish = (next: PointerEvent | undefined) => {
        cleanup()
        if (!next) session.cancel?.()
        else if (moved) session.end(next)
        else session.click?.()
      }
      const up = (next: PointerEvent) => finish(next)
      const cancel = () => finish(undefined)
      const key = (next: KeyboardEvent) => {
        if (next.key === 'Escape') finish(undefined)
        // An undo would move the bars the drag started from (D98).
        else if (isUndoKey(next)) next.preventDefault()
      }
      function cleanup() {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', cancel)
        window.removeEventListener('keydown', key, true)
        stop.current = null
        if (moved) onActiveChange?.(false)
      }

      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', cancel)
      // Captured, so it runs before the undo stack's listener.
      window.addEventListener('keydown', key, true)
      stop.current = cleanup
    },
    [onActiveChange],
  )
}

export type StartDrag = ReturnType<typeof usePointerDrag>
