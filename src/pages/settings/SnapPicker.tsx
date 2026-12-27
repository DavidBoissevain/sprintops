import { cn } from '@/lib/utils'
import { planColours, planLooks } from '../plan/plan-colours.ts'
import type { Snap } from '../plan/plan-layout.ts'
import { PictureChoice, type Choice } from './PictureChoice.tsx'

const options: Choice<Snap>[] = [
  { value: 'sprint', label: 'Sprints', note: 'Bars start and end with a sprint.', picture: <SnapPicture snap="sprint" /> },
  { value: 'day', label: 'Days', note: 'Bars can start and end on any day.', picture: <SnapPicture snap="day" /> },
]

// Whether bars on the delivery plan snap to whole sprints or to days.
export function SnapPicker({ snap, onChange }: { snap: Snap; onChange: (snap: Snap) => void }) {
  return (
    <PictureChoice
      id="snap"
      title="Snap bars to"
      note="Where a bar lands when you drop it or drag its edge."
      options={options}
      value={snap}
      onChange={onChange}
      className="sm:grid-cols-2"
    />
  )
}

const days = 14
const sprints = [0, 1, 2]

// The two bars in each picture, in days from the start of its three sprints.
const pictureBars = {
  sprint: [
    { from: 0, to: 28 },
    { from: 14, to: 42 },
  ],
  day: [
    { from: 4, to: 24 },
    { from: 18, to: 36 },
  ],
}
const colours = [planColours.orange.plan, planColours.blue.plan]

const percent = (day: number) => `${(day / (days * sprints.length)) * 100}%`

function SnapPicture({ snap }: { snap: Snap }) {
  return (
    <span aria-hidden className="pointer-events-none relative block h-26 border-b bg-background">
      {snap === 'day' &&
        Array.from({ length: days * sprints.length }, (_, day) => day)
          .filter((day) => day % days !== 0)
          .map((day) => <span key={day} className="absolute inset-y-0 border-l" style={{ left: percent(day) }} />)}
      {sprints.slice(1).map((sprint) => (
        <span key={sprint} className="absolute inset-y-0 border-l border-foreground/25" style={{ left: percent(sprint * days) }} />
      ))}
      {pictureBars[snap].map(({ from, to }, index) => (
        <span
          key={from}
          className={cn('absolute h-6', index === 0 ? 'top-4' : 'top-14', planLooks.subtle.card, colours[index])}
          style={{ left: percent(from), width: percent(to - from) }}
        />
      ))}
    </span>
  )
}
