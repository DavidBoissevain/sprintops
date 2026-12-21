import type { Iteration } from '../../../lib/azure-devops.ts'
import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import { TaskboardEmpty } from '../TaskboardEmpty.tsx'
import { defaultHours } from './capacity-logic.ts'
import { AddPeople } from './AddPeople.tsx'
import type { CapacityPageClient } from './CapacityGrid.tsx'
import { useAddPeople } from './use-capacity.ts'

// An empty capacity grid: rows of dashed avatars and day tiles, and a person's row
// dropping into the first one. Drawn with the theme's colors, like the empty board.
function EmptyCapacityArt() {
  const tiles = [0, 1, 2, 3, 4, 5].map((index) => 84 + index * 16)
  const rows = [56, 80, 104]
  const sparkle = 'M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3 Z'
  return (
    <svg viewBox="0 0 220 150" aria-hidden="true" className="w-80 max-w-full">
      <rect x="10" y="14" width="200" height="124" rx="14" className="fill-muted/70 stroke-border" />
      <rect x="22" y="28" width="176" height="98" rx="8" className="fill-background/70" />
      {tiles.map((x) => (
        <rect key={x} x={x + 2} y="40" width="8" height="3" rx="1.5" className="fill-muted-foreground/25" />
      ))}
      {rows.map((y) => (
        <g key={y}>
          <circle cx="40" cy={y + 8} r="7" strokeDasharray="3 2.5" className="fill-none stroke-muted-foreground/30" />
          <rect x="52" y={y + 6} width="22" height="4" rx="2" className="fill-muted-foreground/20" />
          {tiles.map((x) => (
            <rect key={x} x={x} y={y + 2} width="12" height="12" rx="3" strokeDasharray="3 2.5" className="fill-none stroke-muted-foreground/30" />
          ))}
        </g>
      ))}
      <ellipse cx="112" cy="76" rx="58" ry="3" className="fill-foreground/8" />
      <g transform="rotate(-5 112 54)">
        <rect x="28" y="40" width="166" height="26" rx="6" className="fill-card stroke-primary" strokeWidth="1.5" />
        <circle cx="42" cy="53" r="7" className="fill-primary/30" />
        <rect x="54" y="51" width="22" height="4" rx="2" className="fill-primary/45" />
        {tiles.map((x) => (
          <rect key={x} x={x + 2} y="47" width="12" height="12" rx="3" className="fill-primary/80" />
        ))}
        <circle cx="48" cy="47" r="5" className="fill-primary" />
        <path d="M48 44.5 V49.5 M45.5 47 H50.5" strokeWidth="1.4" strokeLinecap="round" className="stroke-primary-foreground" />
      </g>
      <path d={sparkle} transform="translate(178 12) scale(1.1)" className="fill-primary/70" />
      <path d={sparkle} transform="translate(30 10) scale(0.7)" className="fill-primary/40" />
      <path d={sparkle} transform="translate(196 142) scale(0.8)" className="fill-primary/40" />
    </svg>
  )
}

// What the Capacity tab shows while nobody has a record in the sprint (D83).
export function CapacityEmpty({ client, sprint, tree }: { client: CapacityPageClient; sprint: Iteration; tree: BacklogNode[] }) {
  const { people, add } = useAddPeople(client, sprint, tree)
  return (
    <TaskboardEmpty
      title={`Nobody in ${sprint.name} yet`}
      art={<EmptyCapacityArt />}
      action={<AddPeople people={people} onAdd={add} variant="default" size="lg" />}
    >
      Add the people who work in this sprint. Each starts at {defaultHours} hours a day, and you can change their hours and days off after.
    </TaskboardEmpty>
  )
}
