import { CalendarIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { dayOfLocal, localDateOf, type Day } from '../../lib/sprint-dates.ts'

const dayMs = 86_400_000
const longDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

interface DatePickerProps {
  value: Day
  onChange: (day: Day) => void
  id?: string
  // Read out when the button has no visible label.
  label?: string
  // "Mon, 4 January 2027", or "4 Jan 2027" where room is short.
  size?: 'long' | 'short'
  className?: string
}

// A button showing the date that opens a calendar, weeks starting on Monday.
export function DatePicker({ value, onChange, id, label, size = 'long', className }: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const text = (size === 'long' ? longDate : shortDate).format(new Date(value * dayMs))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button id={id} type="button" variant="outline" aria-label={label ? `${label}: ${text}` : undefined} className={cn('justify-start font-normal', className)}>
            <CalendarIcon />
            {text}
          </Button>
        }
      />
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          weekStartsOn={1}
          selected={localDateOf(value)}
          defaultMonth={localDateOf(value)}
          onSelect={(picked) => {
            onChange(dayOfLocal(picked))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
