import { useId } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  XAxis,
  YAxis,
  type DotItemDotProps,
  type XAxisTickContentProps,
} from 'recharts'
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart'
import type { Day } from '../../../lib/sprint-dates.ts'
import type { BurndownPoint } from './burndown-logic.ts'

const dayMs = 24 * 60 * 60 * 1000
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const dateOf = (day: Day) => new Date(day * dayMs)
const hours = (value: number) => `${Math.round(value)} h`

// The colours are set on the marks, not here: a colour in the config makes the chart
// write a <style> tag, which the build's CSP refuses.
const config = { work: { label: 'Work left' }, capacity: { label: 'Capacity left' } } satisfies ChartConfig

// Capacity is the reference, so it's a thin grey line that sits behind the work (D89).
const capacityStroke = 'color-mix(in oklab, var(--foreground) 45%, transparent)'
const futureFill = 'color-mix(in oklab, var(--muted) 45%, transparent)'

function Legend() {
  return (
    <div className="flex items-center gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-[3px] border-t-2 border-primary bg-primary/20" />
        Work left
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-4.5 border-t-[1.5px] border-dashed" style={{ borderColor: capacityStroke }} />
        Capacity left
      </span>
    </div>
  )
}

// A day under the chart, "Thu 10", with the month under the first day and the first
// day of a new month, and "Today" under today in the primary colour.
function DayTick({ tick, points, today }: { tick: XAxisTickContentProps; points: BurndownPoint[]; today: Day }) {
  const x = Number(tick.x)
  const y = Number(tick.y)
  const index = tick.payload.index
  const day = points[index]?.day
  if (day === undefined) return null
  const date = dateOf(day)
  const newMonth = index === 0 || (index > 0 && dateOf(points[index - 1].day).getUTCMonth() !== date.getUTCMonth())
  const isToday = day === today
  return (
    <text x={x} y={y + 12} textAnchor="middle" className={isToday ? 'fill-primary font-semibold' : 'fill-muted-foreground'} fontSize={11}>
      <tspan x={x}>{`${weekday.format(date)} ${date.getUTCDate()}`}</tspan>
      {(isToday || newMonth) && (
        <tspan x={x} dy={14}>
          {isToday ? 'Today' : month.format(date)}
        </tspan>
      )}
    </text>
  )
}

function Tooltip({ point }: { point?: BurndownPoint }) {
  if (!point) return null
  const gap = point.work === undefined ? undefined : point.capacity - point.work
  return (
    <div className="grid min-w-44 gap-1 rounded-lg border bg-popover px-2.5 py-2 text-xs shadow-md">
      <div>
        <div className="text-sm font-semibold">{longDay.format(dateOf(point.day))}</div>
        <div className="text-muted-foreground">{point.now ? 'Now' : point.work === undefined ? 'To come' : 'End of the day'}</div>
      </div>
      {point.work !== undefined && (
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-[2px] bg-primary" />
          Work left
          <span className="ml-auto pl-4 font-medium tabular-nums">{hours(point.work)}</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <span className="w-2.5 border-t-[1.5px] border-dashed" style={{ borderColor: capacityStroke }} />
        Capacity left
        <span className="ml-auto pl-4 font-medium tabular-nums">{hours(point.capacity)}</span>
      </div>
      {gap !== undefined && (
        <div className="-mx-2.5 mt-0.5 flex items-center gap-2 border-t px-2.5 pt-1.5">
          {Math.round(gap) >= 0 ? 'Spare' : 'Short'}
          <span className={`ml-auto pl-4 font-medium tabular-nums ${Math.round(gap) >= 0 ? 'text-ok' : 'text-destructive'}`}>{hours(Math.abs(gap))}</span>
        </div>
      )}
    </div>
  )
}

// The last point with work gets a dot and its value, so the number reads without hovering.
function EndDot({ props, last, atEnd }: { props: DotItemDotProps; last: number; atEnd: boolean }) {
  const { cx, cy, index } = props
  if (index !== last || cx === undefined || cy === undefined) return null
  return (
    <g>
      <circle cx={cx} cy={cy} r={4.5} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
      <text
        x={atEnd ? Number(cx) - 9 : Number(cx) + 9}
        y={Number(cy) - 9}
        textAnchor={atEnd ? 'end' : 'start'}
        fontSize={12}
        fontWeight={600}
        className="fill-foreground"
        stroke="var(--background)"
        strokeWidth={4}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {hours(props.payload.work)}
      </text>
    </g>
  )
}

// Work left as a line with a fill that fades out, and capacity left as a thin dashed line,
// under a title and legend (D89). Today has a dotted line, and the days after it are shaded.
// Loaded when the tab first opens, so the other pages don't pay for Recharts.
export default function BurndownChart({ points, today }: { points: BurndownPoint[]; today: Day }) {
  const gradient = `burndown-work-${useId().replace(/:/g, '')}`
  const last = points.findLastIndex((point) => point.work !== undefined)
  const nowDay = points.find((point) => point.now)?.day
  const lastDay = points.at(-1)?.day
  // Only while the sprint runs: before it starts, its live dot sits on the first day.
  const future = nowDay !== undefined && nowDay <= today && lastDay !== undefined && nowDay !== lastDay
  return (
    <div className="flex flex-col gap-1 pt-3.5 pb-2">
      <div className="flex items-center gap-4 px-5">
        <span className="text-sm font-semibold">Hours left</span>
        <span className="flex-1" />
        <Legend />
      </div>
      <ChartContainer config={config} className="aspect-auto h-75 w-full pr-5">
        <ComposedChart data={points} margin={{ top: 16, right: 16, bottom: 0, left: 8 }}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--primary)', stopOpacity: 0.22 }} />
              <stop offset="100%" style={{ stopColor: 'var(--primary)', stopOpacity: 0.02 }} />
            </linearGradient>
          </defs>
          {future && <ReferenceArea x1={nowDay} x2={lastDay} fill={futureFill} fillOpacity={1} stroke="none" />}
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="day"
            interval={0}
            tickLine={false}
            axisLine={false}
            height={36}
            tick={(tick: XAxisTickContentProps) => <DayTick tick={tick} points={points} today={today} />}
          />
          <YAxis tickLine={false} axisLine={false} width={48} allowDecimals={false} tickFormatter={(value: number) => (value ? `${value} h` : '0')} />
          <ChartTooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeOpacity: 0.45 }}
            isAnimationActive={false}
            content={({ active, payload }) => (active ? <Tooltip point={payload?.[0]?.payload as BurndownPoint | undefined} /> : null)}
          />
          <Line
            dataKey="capacity"
            type="linear"
            stroke={capacityStroke}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={{ r: 3.5, fill: 'var(--muted-foreground)', stroke: 'var(--background)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
          <Area
            dataKey="work"
            type="linear"
            fill={`url(#${gradient})`}
            fillOpacity={1}
            stroke="var(--primary)"
            strokeWidth={2}
            strokeLinejoin="round"
            dot={(props: DotItemDotProps) => <EndDot key={props.index} props={props} last={last} atEnd={last === points.length - 1} />}
            activeDot={{ r: 4, fill: 'var(--primary)', stroke: 'var(--background)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
          {future && <ReferenceLine x={nowDay} stroke="var(--primary)" strokeOpacity={0.5} strokeDasharray="2 3" />}
        </ComposedChart>
      </ChartContainer>
    </div>
  )
}
