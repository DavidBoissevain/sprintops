import { CircleCheck, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Day } from '../../../lib/sprint-dates.ts'
import { cn } from '@/lib/utils'
import { fitOf, type BurndownSummary } from './burndown-logic.ts'

const dayMs = 24 * 60 * 60 * 1000
const shortDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

function Stat({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="min-w-40 border-r px-5 pt-3 pb-3.5 last:border-r-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex h-8 items-center gap-0.5 text-[1.375rem] font-semibold tracking-tight tabular-nums">{children}</div>
      {note && <div className="text-xs text-muted-foreground tabular-nums">{note}</div>}
    </div>
  )
}

const Hours = ({ value }: { value: number }) => (
  <>
    {Math.round(value)}
    <span className="text-sm font-medium tracking-normal text-muted-foreground">h</span>
  </>
)

// "−5 h since Fri 18"
function sinceNote({ work, previous }: BurndownSummary) {
  if (!previous) return undefined
  const change = Math.round(work - previous.work)
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±'
  return `${sign}${Math.abs(change)} h since ${shortDay.format(new Date(previous.day * dayMs))}`
}

function daysNote({ daysAfter, finished, point }: BurndownSummary, today: Day) {
  if (finished) return undefined
  const days = `${daysAfter} working ${daysAfter === 1 ? 'day' : 'days'}`
  return point.day > today ? `${days} after the first` : `${days} after today`
}

// The numbers above the chart (D89): work left, capacity left, and whether the work fits.
export function BurndownStats({ summary, today }: { summary: BurndownSummary; today: Day }) {
  const fit = fitOf(summary)
  const Icon = fit.ok ? CircleCheck : TriangleAlert
  return (
    <div className="flex flex-wrap border-b">
      <Stat label={summary.finished ? 'Work left at the end' : 'Work left'} note={sinceNote(summary)}>
        <Hours value={summary.work} />
      </Stat>
      <Stat label="Capacity left" note={daysNote(summary, today)}>
        <Hours value={summary.capacity} />
      </Stat>
      <Stat label={summary.finished ? 'Result' : 'Does it fit?'}>
        <span
          className={cn(
            'inline-flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[0.8125rem] font-medium tracking-normal',
            fit.ok ? 'bg-ok/12 text-ok' : 'bg-destructive/12 text-destructive',
          )}
        >
          <Icon className="size-3.5" />
          {fit.text}
        </span>
      </Stat>
    </div>
  )
}
