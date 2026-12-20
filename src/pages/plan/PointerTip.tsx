import type { ReactNode } from 'react'

// A label that follows the pointer during a drag.
export function PointerTip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none fixed z-50 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background shadow-md"
      style={{ left: x + 14, top: y + 14 }}
    >
      {children}
    </div>
  )
}
