import { cn } from '@/lib/utils'
import { planColours, planLooks, type BarLook } from '../plan/plan-colours.ts'
import { PictureChoice, type Choice } from './PictureChoice.tsx'

const options: Choice<BarLook>[] = [
  { value: 'subtle', label: 'Subtle', note: 'A coloured edge on a plain bar.', picture: <LookPicture look="subtle" /> },
  { value: 'medium', label: 'Medium', note: 'A tint with the title in colour.', picture: <LookPicture look="medium" /> },
  { value: 'strong', label: 'Strong', note: 'Bars filled with colour.', picture: <LookPicture look="strong" /> },
]

// How much of an item's colour its bar on the delivery plan shows (D102).
export function BarColourPicker({ look, onChange }: { look: BarLook; onChange: (look: BarLook) => void }) {
  return (
    <PictureChoice
      id="bar-look"
      title="Bar colour"
      note="How much of an item’s colour its bar shows."
      options={options}
      value={look}
      onChange={onChange}
      className="sm:grid-cols-3"
    />
  )
}

// The same few bars over three sprints in each look, with a line for the title.
function LookPicture({ look }: { look: BarLook }) {
  const bar = cn('absolute flex h-6 items-center pr-2 pl-3', planLooks[look].card)
  const title = <span className="h-1 w-3/5 rounded-full bg-current opacity-35" />
  return (
    <span aria-hidden className="pointer-events-none relative block h-26 border-b bg-background">
      <span className="absolute inset-y-0 left-1/3 border-l border-foreground/25" />
      <span className="absolute inset-y-0 left-2/3 border-l border-foreground/25" />
      <span className={cn(bar, 'top-2.5 left-0.5 w-[calc(66.667%-3px)]', planColours.red.plan)}>{title}</span>
      <span className={cn(bar, 'top-10 left-[calc(33.333%+2px)] w-[calc(66.667%-4px)]', planColours.blue.plan)}>{title}</span>
      <span className={cn(bar, 'top-17.5 left-0.5 w-[calc(33.333%-3px)]', planColours.purple.plan)}>{title}</span>
      <span className={cn(bar, 'top-17.5 left-[calc(33.333%+2px)] w-[calc(66.667%-4px)]', planColours.orange.plan)}>{title}</span>
    </span>
  )
}
