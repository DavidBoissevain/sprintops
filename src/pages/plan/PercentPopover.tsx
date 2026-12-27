import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { formatPercent, parsePercent } from './plan-layout.ts'

const quickPicks = [10, 20, 25, 33, 50, 100]

interface PercentPopoverProps {
  sprintName: string
  percent?: number
  className?: string
  onChange: (percent: number | undefined) => void
}

// The share of the team's time a bar gets in one sprint, kept with the team's plan.
// Shown under the bar's title, at the start of the sprint.
export function PercentPopover({ sprintName, percent, className, onChange }: PercentPopoverProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)

  function openChange(next: boolean) {
    if (next) {
      setDraft(percent === undefined ? '' : String(percent))
      setInvalid(false)
    }
    setOpen(next)
  }

  function pick(value: number | undefined) {
    onChange(value)
    setOpen(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parsePercent(draft)
    if (!parsed) {
      setInvalid(true)
      return
    }
    pick(parsed.value)
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Share of ${sprintName}${percent === undefined ? '' : `: ${formatPercent(percent)}`}`}
            // The bar is dragged from anywhere else, but not from here.
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={cn(
              'rounded px-1 text-[0.6875rem] leading-4 font-medium tabular-nums text-muted-foreground hover:bg-foreground/10 hover:text-foreground',
              percent === undefined && 'opacity-0 group-hover:opacity-70 focus-visible:opacity-70',
              open && 'opacity-100',
              className,
            )}
          />
        }
      >
        {percent === undefined ? '+ %' : formatPercent(percent)}
      </PopoverTrigger>
      {/* React events bubble out of the portal to the bar, which would drag or open the item. */}
      <PopoverContent
        align="start"
        className="w-60"
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="plan-percent">
            Share of the team's time in {sprintName}
          </label>
          <div className="flex gap-1.5">
            <Input
              id="plan-percent"
              autoFocus
              inputMode="decimal"
              placeholder="%"
              aria-invalid={invalid}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setInvalid(false)
              }}
              onFocus={(event) => event.target.select()}
              className="tabular-nums"
            />
            <Button type="submit">Set</Button>
          </div>
          {invalid && <span className="text-xs text-destructive">Enter a number from 0 to 1000</span>}
          <div className="flex flex-wrap gap-1">
            {quickPicks.map((value) => (
              <Button key={value} type="button" size="sm" variant={value === percent ? 'secondary' : 'outline'} onClick={() => pick(value)}>
                {value}%
              </Button>
            ))}
            {percent !== undefined && (
              <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => pick(undefined)}>
                Clear
              </Button>
            )}
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
