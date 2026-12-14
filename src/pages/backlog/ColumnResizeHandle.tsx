import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { clampColumnWidth, columnWidthLimits, titleId } from './backlog-columns.ts'

const dragThreshold = 3
const keyStep = 0.5

interface Drag {
  startX: number
  // In rem.
  startWidth: number
  remPx: number
  moved: boolean
}

interface ColumnResizeHandleProps {
  id: string
  label: string
  // The saved width in rem, if there is one.
  width?: number
  // Called on every move of a drag, so the parent can update the grid without re-rendering.
  onPreview: (width: number) => void
  onCommit: (width: number) => void
  onReset: () => void
}

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

// The width the header cell has now, which for a flexible Title is only known on screen.
function renderedWidth(handle: HTMLElement, rem: number) {
  return (handle.parentElement?.getBoundingClientRect().width ?? 0) / rem
}

// Sits on the right edge of a header cell (D57). Drag to resize, double-click to reset,
// or focus it and use the arrow keys.
export function ColumnResizeHandle({ id, label, width, onPreview, onCommit, onReset }: ColumnResizeHandleProps) {
  const drag = useRef<Drag | null>(null)
  const [dragging, setDragging] = useState(false)

  function widthAt(current: Drag, clientX: number) {
    return clampColumnWidth(id, current.startWidth + (clientX - current.startX) / current.remPx)
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const rem = remPx()
    drag.current = { startX: event.clientX, startWidth: renderedWidth(event.currentTarget, rem), remPx: rem, moved: false }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current) return
    if (!current.moved) {
      if (Math.abs(event.clientX - current.startX) < dragThreshold) return
      current.moved = true
      setDragging(true)
    }
    onPreview(widthAt(current, event.clientX))
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    drag.current = null
    if (!current?.moved) return
    setDragging(false)
    onCommit(widthAt(current, event.clientX))
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const current = width ?? renderedWidth(event.currentTarget, remPx())
    onCommit(clampColumnWidth(id, current + (event.key === 'ArrowRight' ? keyStep : -keyStep)))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      aria-valuenow={width}
      aria-valuemin={id === titleId ? columnWidthLimits.titleMin : columnWidthLimits.min}
      aria-valuemax={columnWidthLimits.max}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      className="group absolute inset-y-0 -right-1 z-10 flex w-2 cursor-col-resize touch-none justify-center outline-none"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onReset}
      onKeyDown={keyDown}
    >
      <span
        aria-hidden
        className={cn(
          'my-2 w-px rounded-full bg-border group-hover:bg-muted-foreground/50 group-focus-visible:w-0.5 group-focus-visible:bg-primary',
          dragging && 'w-0.5 bg-primary group-hover:bg-primary',
        )}
      />
    </div>
  )
}
