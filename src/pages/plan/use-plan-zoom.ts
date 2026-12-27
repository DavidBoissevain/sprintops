import { useEffect, useEffectEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { columnWidthAt, scrollAfterZoom, stepZoom, wheelZoom } from './plan-zoom.ts'

interface PlanZoomOptions {
  scroller: RefObject<HTMLDivElement | null>
  // Whether the plan is on the page: without sprints there is nothing to zoom.
  shown: boolean
  zoom: number
  onZoom: (zoom: number) => void
  // A drag keeps the sprint width it started with, so zooming halfway would drop
  // the bar on other dates than the ones under it.
  dragging: boolean
}

// Zooming the plan with the buttons, and with Ctrl+scroll or a trackpad pinch over it.
export function usePlanZoom({ scroller, shown, zoom, onZoom, dragging }: PlanZoomOptions) {
  // Keeps what is `offset` pixels from the left of the view in place. The new
  // width has to be on the page before it can scroll there.
  function zoomTo(next: number, offset: number) {
    const element = scroller.current
    if (!element || dragging || next === zoom) return
    const left = scrollAfterZoom(element.scrollLeft, offset, columnWidthAt(zoom), columnWidthAt(next))
    flushSync(() => onZoom(next))
    element.scrollTo({ left })
  }

  // The buttons keep the middle of the view in place.
  function step(direction: 'in' | 'out') {
    const next = stepZoom(zoom, direction)
    if (next !== undefined) zoomTo(next, (scroller.current?.clientWidth ?? 0) / 2)
  }

  const wheel = useEffectEvent((event: WheelEvent) => {
    // A pinch on a trackpad arrives as Ctrl+scroll too.
    if (!event.ctrlKey) return
    event.preventDefault()
    // With a button down, a drag may be about to start.
    if (event.buttons !== 0 || !scroller.current) return
    zoomTo(wheelZoom(zoom, event.deltaY, event.deltaMode), event.clientX - scroller.current.getBoundingClientRect().left)
  })

  // React listens for `onWheel` passively, which can't stop the browser zooming the page.
  useEffect(() => {
    const element = scroller.current
    if (!shown || !element) return
    const listener = (event: WheelEvent) => wheel(event)
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [scroller, shown])

  return step
}
