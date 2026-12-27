import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { barsInBox, boxBetween, type Box } from './plan-geometry.ts'
import type { Grid, PlacedBar } from './plan-layout.ts'
import { autoScroll, type StartDrag } from './use-pointer-drag.ts'

interface BarSelectionOptions {
  grid: Grid
  // Every bar on the plan, in the row it shows now.
  bars: (PlacedBar & { row: number })[]
  scroller: RefObject<HTMLDivElement | null>
  body: RefObject<HTMLDivElement | null>
  startDrag: StartDrag
}

const none: ReadonlySet<number> = new Set()

// Drag over the empty plan to draw a box that selects the bars it touches, to move,
// colour or remove them together (D97). A click on the empty plan clears the selection.
export function useBarSelection({ grid, bars, scroller, body, startDrag }: BarSelectionOptions) {
  const [ids, setIds] = useState(none)
  // The box being drawn, from the top left of the plan's body.
  const [box, setBox] = useState<Box>()
  // Without the bars that left the plan since.
  const selected: ReadonlySet<number> = new Set(bars.flatMap(({ id }) => (ids.has(id) ? [id] : [])))

  function startBox(event: ReactPointerEvent) {
    const element = scroller.current
    const area = body.current
    if (!element || !area || event.button !== 0 || event.pointerType === 'touch') return
    const target = event.target as Element
    if (!area.contains(target) || target.closest('button, a, input, textarea, [role="button"]')) return

    // Kept inside the plan, or the box would stretch what can be scrolled.
    const pointAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const rect = area.getBoundingClientRect()
      return {
        x: Math.min(rect.width, Math.max(0, clientX - rect.left)),
        y: Math.min(rect.height, Math.max(0, clientY - rect.top)),
      }
    }
    const start = pointAt(event)
    const before = ids
    startDrag(event, {
      move(pointer) {
        autoScroll(element, pointer)
        const next = boxBetween(start, pointAt(pointer))
        setBox(next)
        setIds(new Set(barsInBox(grid, bars, next)))
      },
      end: () => setBox(undefined),
      click: () => setIds(none),
      cancel() {
        setBox(undefined)
        setIds(before)
      },
    })
  }

  return { selected, box, startBox, clear: () => setIds(none) }
}
