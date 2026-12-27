import type { ReactNode } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

export interface Choice<T extends string> {
  value: T
  label: string
  note: string
  picture: ReactNode
}

interface PictureChoiceProps<T extends string> {
  // Starts the ids of the texts that name the group and its options.
  id: string
  title: string
  note: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
  // The columns the cards are in.
  className: string
}

// A setting as a row of cards to pick one from, with a picture of each option.
export function PictureChoice<T extends string>({ id, title, note, options, value, onChange, className }: PictureChoiceProps<T>) {
  return (
    <div>
      <div id={`${id}-title`} className="font-medium">
        {title}
      </div>
      <p id={`${id}-note`} className="mt-0.5 text-muted-foreground">
        {note}
      </p>
      <RadioGroup
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-note`}
        value={value}
        onValueChange={(next: T) => onChange(next)}
        className={cn('mt-2.5 gap-3', className)}
      >
        {options.map((option) => {
          const optionId = `${id}-${option.value}`
          return (
            <label
              key={option.value}
              className="cursor-pointer overflow-hidden rounded-lg border border-input hover:bg-accent has-data-checked:border-primary has-data-checked:ring-1 has-data-checked:ring-primary"
            >
              {option.picture}
              <span className="flex gap-2.5 px-3.5 py-3">
                <RadioGroupItem value={option.value} aria-labelledby={optionId} aria-describedby={`${optionId}-note`} className="mt-0.5 cursor-pointer" />
                <span>
                  <span id={optionId} className="block font-medium">
                    {option.label}
                  </span>
                  <span id={`${optionId}-note`} className="block text-muted-foreground">
                    {option.note}
                  </span>
                </span>
              </span>
            </label>
          )
        })}
      </RadioGroup>
    </div>
  )
}
