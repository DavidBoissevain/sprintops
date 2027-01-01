import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

const keyStep = 24

// On the bottom edge of the editor, its parent. Drag to make it taller, double-click to go back,
// or focus it and use the arrow keys. Only the cursor shows it, and a line on keyboard focus:
// a visible handle was too busy. It never gets smaller than `min`, or than its text.
export function HeightGrabber({ label, min, onResize }: { label: string; min: number; onResize: (height: number) => void }) {
  const drag = useRef<{ startY: number; startHeight: number } | null>(null)

  const heightOf = (handle: HTMLElement) => handle.parentElement?.offsetHeight ?? min
  const resize = (height: number) => onResize(Math.max(min, Math.round(height)))

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    // Also keeps the focus, and so the caret, in the text.
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startY: event.clientY, startHeight: heightOf(event.currentTarget) }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current) resize(drag.current.startHeight + event.clientY - drag.current.startY)
  }

  function endDrag() {
    drag.current = null
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    resize(heightOf(event.currentTarget) + (event.key === 'ArrowDown' ? keyStep : -keyStep))
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={`Resize ${label.toLowerCase()}`}
      tabIndex={0}
      className="group absolute inset-x-0 -bottom-1.5 z-20 flex h-3 cursor-row-resize touch-none items-center justify-center outline-none"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => onResize(min)}
      onKeyDown={keyDown}
    >
      <span aria-hidden className="h-0.5 w-9 rounded-full group-focus-visible:bg-primary" />
    </div>
  )
}
