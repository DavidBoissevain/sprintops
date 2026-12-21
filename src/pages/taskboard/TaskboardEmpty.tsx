import type { ReactNode } from 'react'

// An empty board: three columns of dashed card slots, and a card dropping into the middle
// one. Drawn with the theme's colors, so it follows light and dark mode.
function EmptyBoardArt() {
  const columns = [22, 84, 146]
  const sparkle = 'M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3 Z'
  return (
    <svg viewBox="0 0 220 150" aria-hidden="true" className="w-80 max-w-full">
      <rect x="10" y="14" width="200" height="124" rx="14" className="fill-muted/70 stroke-border" />
      {columns.map((x) => (
        <g key={x}>
          <rect x={x} y="28" width="52" height="98" rx="8" className="fill-background/70" />
          <rect x={x + 8} y="35" width="24" height="5" rx="2.5" className="fill-muted-foreground/25" />
          <rect x={x + 6} y="48" width="40" height="28" rx="5" strokeDasharray="4 3" className="fill-none stroke-muted-foreground/30" />
          <rect x={x + 6} y="84" width="40" height="28" rx="5" strokeDasharray="4 3" className="fill-none stroke-muted-foreground/30" />
        </g>
      ))}
      <ellipse cx="110" cy="96" rx="24" ry="3.5" className="fill-foreground/8" />
      <g transform="rotate(-7 110 64)">
        <rect x="80" y="46" width="60" height="36" rx="6" className="fill-card stroke-primary" strokeWidth="1.5" />
        <rect x="80" y="46" width="4" height="36" rx="2" className="fill-primary" />
        <rect x="90" y="54" width="36" height="4" rx="2" className="fill-primary/45" />
        <rect x="90" y="62" width="24" height="4" rx="2" className="fill-primary/25" />
        <circle cx="128" cy="73" r="4" className="fill-primary/30" />
      </g>
      <path d={sparkle} transform="translate(168 10) scale(1.1)" className="fill-primary/70" />
      <path d={sparkle} transform="translate(52 8) scale(0.7)" className="fill-primary/40" />
      <path d={sparkle} transform="translate(196 142) scale(0.8)" className="fill-primary/40" />
    </svg>
  )
}

// What the taskboard shows in place of rows: the drawing, a short bold title, a line on
// why the board is empty and, if there is one, what to do about it.
export function TaskboardEmpty({ title, art = <EmptyBoardArt />, action, children }: { title: string; art?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      {art}
      <div className="flex max-w-md flex-col gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="text-base text-balance text-muted-foreground">{children}</p>
      </div>
      {action}
    </div>
  )
}
