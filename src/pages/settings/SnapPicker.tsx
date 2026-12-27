import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { planCard, planColours } from '../plan/plan-colours.ts'
import type { Snap } from '../plan/plan-layout.ts'

const options: { value: Snap; label: string; note: string }[] = [
  { value: 'sprint', label: 'Sprints', note: 'Bars start and end with a sprint.' },
  { value: 'day', label: 'Days', note: 'Bars can start and end on any day.' },
]

// Whether bars on the delivery plan snap to whole sprints or to days, with a
// picture of each.
export function SnapPicker({ snap, onChange }: { snap: Snap; onChange: (snap: Snap) => void }) {
  return (
    <div className="mt-3">
      <div id="snap-title" className="font-medium">
        Snap bars to
      </div>
      <p id="snap-note" className="mt-0.5 text-muted-foreground">
        Where a bar lands when you drop it or drag its edge.
      </p>
      <RadioGroup
        aria-labelledby="snap-title"
        aria-describedby="snap-note"
        value={snap}
        onValueChange={(value: Snap) => onChange(value)}
        className="mt-2.5 gap-3 sm:grid-cols-2"
      >
        {options.map(({ value, label, note }) => (
          <label
            key={value}
            className="cursor-pointer overflow-hidden rounded-lg border border-input hover:bg-accent has-data-checked:border-primary has-data-checked:ring-1 has-data-checked:ring-primary"
          >
            <SnapPicture snap={value} />
            <span className="flex gap-2.5 px-3.5 py-3">
              <RadioGroupItem value={value} aria-labelledby={`snap-${value}`} aria-describedby={`snap-${value}-note`} className="mt-0.5 cursor-pointer" />
              <span>
                <span id={`snap-${value}`} className="block font-medium">
                  {label}
                </span>
                <span id={`snap-${value}-note`} className="block text-muted-foreground">
                  {note}
                </span>
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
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
          className={cn('absolute h-6', index === 0 ? 'top-4' : 'top-14', planCard, colours[index])}
          style={{ left: percent(from), width: percent(to - from) }}
        />
      ))}
    </span>
  )
}
