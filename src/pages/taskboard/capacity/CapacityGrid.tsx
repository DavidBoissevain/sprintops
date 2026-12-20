import { Check, Eraser, MoreHorizontal, Plus, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { PersonAvatar, PersonName } from '../../../components/person/Person.tsx'
import type { Identity, Iteration } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import type { Day } from '../../../lib/sprint-dates.ts'
import { toasts } from '../../../lib/toasts.ts'
import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import { parseEffort } from '../../backlog/edit/item-edits.ts'
import { Picker } from '../../backlog/item-dialog/Picker.tsx'
import type { CapacityClient } from './capacity-api.ts'
import {
  activitiesToSave,
  addablePeople,
  defaultHours,
  hoursEditable,
  hoursPerDay,
  inOrder,
  memberStats,
  mergeDaysOff,
  offDaysIn,
  paintRange,
  sameDays,
  sprintDays,
  sprintRange,
  teamHours,
  withHoursPerDay,
  type CapacityData,
  type MemberCapacity,
} from './capacity-logic.ts'
import { useCapacity, useCapacityWrites, type CapacityWriteClient } from './use-capacity.ts'

export type CapacityPageClient = CapacityClient & CapacityWriteClient

const dayMs = 24 * 60 * 60 * 1000
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const dateOf = (day: Day) => new Date(day * dayMs)
const hoursLabel = (hours: number | undefined) => (hours === undefined ? '–' : `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`)
const daysLabel = (count: number) => (count ? `${count} day${count === 1 ? '' : 's'}` : '–')

// A past sprint's history isn't filled in by opening it. "Past" goes by the dates:
// Azure DevOps calls a team's last sprint "current" long after it ended (checked 2026-12-20).
const filledSprints = new Set<string>()

// Cells carry the row's background, so the sticky first column covers what scrolls under it.
const cellBackground = (mine: boolean) =>
  cn(
    'bg-background group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]',
    mine && 'bg-[color-mix(in_oklab,var(--primary)_5%,var(--background))] group-hover:bg-[color-mix(in_oklab,var(--primary)_8%,var(--background))]',
  )

type TileState = 'work' | 'off' | 'team' | 'open'

const stripes = 'bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--foreground)_16%,transparent)_0_1.5px,transparent_1.5px_5px)]'

function tileClass(state: TileState, past: boolean) {
  return cn(
    'grid size-[26px] place-items-center rounded-md border-[1.5px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
    state === 'work' && 'border-primary bg-primary text-primary-foreground hover:border-transparent hover:bg-primary/85',
    state === 'work' && past && 'border-transparent bg-primary/45 hover:bg-primary/55',
    state === 'off' && 'border-input hover:border-foreground/40 dark:bg-input/30',
    state === 'off' && past && 'opacity-60',
    state === 'team' && cn('border-border', stripes),
    state === 'open' && 'border-dashed border-input hover:border-foreground/40',
  )
}

function Legend() {
  const swatch = 'grid size-3.5 place-items-center rounded-[4px] border-[1.5px]'
  return (
    <span className="flex items-center gap-3 font-normal">
      <span className="flex items-center gap-1">
        <span className={cn(swatch, 'border-primary bg-primary text-primary-foreground')}>
          <Check className="size-2.5" strokeWidth={3} />
        </span>
        Working
      </span>
      <span className="flex items-center gap-1">
        <span className={cn(swatch, 'border-input')} />
        Off
      </span>
      <span className="flex items-center gap-1">
        <span className={cn(swatch, 'border-border', stripes)} />
        Team off
      </span>
    </span>
  )
}

function HoursInput({ member, onSave }: { member: MemberCapacity; onSave: (hours: number) => void }) {
  const value = hoursPerDay(member.activities)
  const editable = hoursEditable(member.activities)
  const [draft, setDraft] = useState<string>()
  const cancelled = useRef(false)
  const name = firstNameFirst(member.person.displayName)

  function finish() {
    const text = draft
    setDraft(undefined)
    if (cancelled.current || text === undefined) {
      cancelled.current = false
      return
    }
    const parsed = parseEffort(text)
    if (!parsed || parsed.value === undefined || parsed.value === value) return
    onSave(Math.min(parsed.value, 24))
  }

  return (
    <Input
      value={draft ?? value?.toString() ?? ''}
      placeholder="–"
      inputMode="decimal"
      disabled={!editable}
      aria-label={`Hours per day for ${name}`}
      title={editable ? 'Hours per day' : `Split over ${member.activities.length} activities in Azure DevOps`}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          cancelled.current = true
          event.currentTarget.blur()
        }
      }}
      className="ml-auto h-7 w-14 px-2 text-right tabular-nums"
    />
  )
}

interface CapacityGridProps {
  client: CapacityPageClient
  sprint: Iteration
  data: CapacityData
  meId?: string
  today: Day
}

// A sprint's capacity (D82): a row per person, you first, and a column per working day.
// A ticked day is a working day; a click unticks a day off. Dragging over a row, or
// Shift-clicking after a click, sets the days in between the same way. The Team days
// off row strikes a day for everyone. Every change saves on its own.
export function CapacityGrid({ client, sprint, data, meId, today }: CapacityGridProps) {
  const writes = useCapacityWrites(client, sprint.id)
  const range = sprintRange(sprint)
  const days = range ? sprintDays(range.start, range.end, data.workingDays) : []
  const past = range !== undefined && range.end < today
  const teamOff = offDaysIn(data.teamDaysOff, days)
  const members = inOrder(data.members, meId)
  const memberOf = (row: string) => data.members.find(({ person }) => person.id.toLowerCase() === row)

  // Opening a current or future sprint gives everyone without hours the default, once
  // per sprint and visit (David, 2026-12-20).
  const missing = data.members.filter(({ saved }) => !saved)
  const fillKey = `${client.teamKey.join('/')}/${sprint.id}`
  const { saveDefaults } = writes
  useEffect(() => {
    if (past || !range || !missing.length || filledSprints.has(fillKey)) return
    filledSprints.add(fillKey)
    saveDefaults(missing.map(({ person }) => person))
  }, [past, range, missing, fillKey, saveDefaults])

  const [draft, setDraft] = useState<{ row: string; off: Set<Day> }>()
  const draftRef = useRef(draft)
  const anchor = useRef<{ row: string; index: number; off: boolean }>(undefined)

  if (!range) return <p className="p-3 text-muted-foreground">{sprint.name} has no dates, so it has no days to plan.</p>

  const offOf = (row: string) => {
    if (row === 'team') return teamOff
    const member = memberOf(row)
    return member ? offDaysIn(member.daysOff, days) : new Set<Day>()
  }
  const shownOff = (row: string) => (draft?.row === row ? draft.off : offOf(row))
  const lockedFor = (row: string) => (row === 'team' ? new Set<Day>() : teamOff)

  function show(next: { row: string; off: Set<Day> } | undefined) {
    draftRef.current = next
    setDraft(next)
  }

  function commit(row: string, off: Set<Day>) {
    if (!range || sameDays(off, offOf(row))) return
    if (row === 'team') {
      writes.save({ kind: 'team', daysOff: mergeDaysOff(data.teamDaysOff, range.start, range.end, off, data.workingDays) })
      return
    }
    const member = memberOf(row)
    if (!member) return
    writes.save({
      kind: 'member',
      person: member.person,
      capacity: { activities: activitiesToSave(member), daysOff: mergeDaysOff(member.daysOff, range.start, range.end, off, data.workingDays) },
    })
  }

  function blockedOnTeamDay(row: string, day: Day) {
    if (row === 'team' || !teamOff.has(day)) return false
    toasts.add({ title: `${longDay.format(dateOf(day))} is a team day off`, description: 'Change it in the Team days off row.', timeout: 4000 })
    return true
  }

  function begin(row: string, index: number, shift: boolean) {
    const day = days[index]
    if (blockedOnTeamDay(row, day)) return
    const before = offOf(row)
    const locked = lockedFor(row)
    if (shift && anchor.current?.row === row) {
      commit(row, paintRange(before, days, anchor.current.index, index, anchor.current.off, locked))
      return
    }
    const off = !before.has(day)
    anchor.current = { row, index, off }
    show({ row, off: paintRange(before, days, index, index, off, locked) })
    const extend = (event: PointerEvent) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>('[data-day-index]')
      if (!target) return
      show({ row, off: paintRange(before, days, index, Number(target.dataset.dayIndex), off, locked) })
    }
    // The painted days are saved once, when the button is let go anywhere.
    const end = () => {
      window.removeEventListener('pointerover', extend)
      const painted = draftRef.current
      show(undefined)
      if (painted?.row === row) commit(row, painted.off)
    }
    window.addEventListener('pointerover', extend)
    window.addEventListener('pointerup', end, { once: true })
  }

  // From the keyboard: Enter or Space switches one day.
  function toggle(row: string, index: number) {
    const day = days[index]
    if (blockedOnTeamDay(row, day)) return
    const before = offOf(row)
    const off = !before.has(day)
    anchor.current = { row, index, off }
    commit(row, paintRange(before, days, index, index, off, lockedFor(row)))
  }

  function clearDaysOff(member: MemberCapacity) {
    if (!range) return
    const before = member.daysOff
    const activities = activitiesToSave(member)
    writes.save({ kind: 'member', person: member.person, capacity: { activities, daysOff: mergeDaysOff(before, range.start, range.end, new Set(), data.workingDays) } })
    toasts.add({
      title: `Cleared ${firstNameFirst(member.person.displayName)}'s days off in ${sprint.name}`,
      timeout: 8000,
      actionProps: {
        children: 'Undo',
        onClick: () => writes.save({ kind: 'member', person: member.person, capacity: { activities, daysOff: before } }),
      },
    })
  }

  const newWeek = (index: number) => index > 0 && days[index] - days[index - 1] > 1

  function tiles(row: string, name: string, stateOf: (day: Day, off: boolean) => TileState) {
    const off = shownOff(row)
    return days.map((day, index) => {
      const state = stateOf(day, off.has(day))
      const label = `${name} · ${longDay.format(dateOf(day))} · ${state === 'work' || state === 'open' ? 'working' : state === 'team' ? 'team day off' : 'off'}`
      return (
        <td key={day} className={cn('border-b p-0', newWeek(index) && 'border-l')}>
          <div className="grid h-10 place-items-center">
            <button
              type="button"
              data-day-index={index}
              aria-label={label}
              aria-pressed={state === 'work' || state === 'open'}
              title={label}
              onPointerDown={(event) => {
                if (event.button !== 0) return
                event.preventDefault()
                begin(row, index, event.shiftKey)
              }}
              onClick={(event) => {
                if (event.detail === 0) toggle(row, index)
              }}
              className={cn(tileClass(state, day < today), row !== 'team' && state === 'team' && 'cursor-not-allowed')}
            >
              {state === 'work' && <Check className="size-3.5" strokeWidth={3} />}
            </button>
          </div>
        </td>
      )
    })
  }

  const statusCell = (id: string) => {
    const status = writes.status[id]
    return (
      <span className="flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground">
        {status === 'saving' && 'Saving…'}
        {status === 'saved' && (
          <>
            <Check className="size-3" />
            Saved
          </>
        )}
      </span>
    )
  }

  const teamOffCount = days.filter((day) => teamOff.has(day)).length

  return (
    <table className="min-w-full border-separate border-spacing-0 text-sm select-none">
      <thead className="sticky top-0 z-20">
        <tr className="text-left text-xs font-medium text-muted-foreground">
          <th className="sticky left-0 z-10 h-14 w-52 min-w-52 border-r border-b bg-background pl-4 font-medium">
            <Legend />
          </th>
          {days.map((day, index) => {
            const date = dateOf(day)
            const newMonth = index === 0 || date.getUTCMonth() !== dateOf(days[index - 1]).getUTCMonth()
            const isToday = day === today
            return (
              <th key={day} className={cn('w-9 min-w-9 border-b bg-background p-0 text-center font-medium leading-tight', newWeek(index) && 'border-l')}>
                <div className="h-3 text-[0.625rem] font-semibold">{newMonth ? month.format(date) : ''}</div>
                <div className={cn('text-[0.6875rem]', isToday && 'text-primary')}>{weekday.format(date)}</div>
                <div
                  className={cn(
                    'mx-auto w-fit min-w-5 rounded-full px-1 text-[0.8125rem] text-foreground',
                    isToday && 'bg-primary text-primary-foreground',
                  )}
                >
                  {date.getUTCDate()}
                </div>
              </th>
            )
          })}
          <th className="w-18 min-w-18 border-b border-l bg-background pr-3 text-right font-medium">h/day</th>
          <th className="w-18 min-w-18 border-b bg-background pr-3 text-right font-medium">Days off</th>
          <th className="w-18 min-w-18 border-b bg-background pr-3 text-right font-medium">Hours</th>
          <th className="w-24 min-w-24 border-b bg-background" />
          <th className="border-b bg-background" />
        </tr>
      </thead>
      <tbody>
        <tr className="group">
          <td className="sticky left-0 z-10 h-10 border-r border-b bg-[color-mix(in_oklab,var(--muted)_35%,var(--background))] pr-2 pl-4">
            <span className="flex items-center gap-1.5">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                <Users className="size-3" />
              </span>
              <span className="flex flex-col leading-tight">
                <span>Team days off</span>
                <span className="text-xs text-muted-foreground">For everyone</span>
              </span>
            </span>
          </td>
          {tiles('team', 'Team', (_day, off) => (off ? 'team' : 'open'))}
          <td className="border-b border-l" />
          <td className="border-b pr-3 text-right text-muted-foreground tabular-nums">{daysLabel(teamOffCount)}</td>
          <td className="border-b" />
          <td className="border-b pr-2">
            <span className="flex justify-end">{statusCell('team')}</span>
          </td>
          <td className="border-b" />
        </tr>
        {members.map((member) => {
          const row = member.person.id.toLowerCase()
          const mine = meId !== undefined && row === meId.toLowerCase()
          const background = cellBackground(mine)
          const name = firstNameFirst(member.person.displayName)
          const stats = memberStats(member, days, teamOff)
          const offInSprint = offOf(row).size
          return (
            <tr key={row} className="group">
              <td className={cn('sticky left-0 z-10 h-10 border-r border-b pr-2 pl-4', background)}>
                <span className="flex min-w-0 items-center gap-1.5" title={name}>
                  <PersonAvatar name={member.person.displayName} imageUrl={member.person.imageUrl} />
                  <span className="min-w-0 truncate">{name}</span>
                  {mine && <span aria-label="(you)" className="inline-block size-1.5 shrink-0 rounded-full bg-primary" />}
                </span>
              </td>
              {tiles(row, name, (day, off) => (teamOff.has(day) ? 'team' : off ? 'off' : 'work'))}
              <td className={cn('border-b border-l px-2', background)}>
                <HoursInput
                  member={member}
                  onSave={(hours) =>
                    writes.save({ kind: 'member', person: member.person, capacity: { activities: withHoursPerDay(member.activities, hours), daysOff: member.daysOff } })
                  }
                />
              </td>
              <td className={cn('border-b pr-3 text-right text-muted-foreground tabular-nums', background)}>{daysLabel(stats.daysOff)}</td>
              <td className={cn('border-b pr-3 text-right font-medium tabular-nums', background)}>{hoursLabel(stats.hours)}</td>
              <td className={cn('border-b pr-2', background)}>
                <span className="flex items-center justify-end gap-1">
                  {statusCell(row)}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${name}`} className="cursor-pointer text-muted-foreground" />}
                    >
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-auto">
                      <DropdownMenuItem disabled={!offInSprint} onClick={() => clearDaysOff(member)} className="cursor-pointer">
                        <Eraser />
                        Clear days off in {sprint.name}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              </td>
              <td className={cn('border-b', background)} />
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// The toolbar's right side on the Capacity tab: the team's hours and "Add person".
export function CapacityActions({
  client,
  sprint,
  previous,
  tree,
}: {
  client: CapacityPageClient
  sprint: Iteration
  previous?: Iteration
  tree: BacklogNode[]
}) {
  const capacity = useCapacity(client, sprint, previous, true)
  const writes = useCapacityWrites(client, sprint.id)
  const range = sprintRange(sprint)
  if (!capacity.data || !range) return null
  const days = sprintDays(range.start, range.end, capacity.data.workingDays)
  const total = teamHours(capacity.data, days)
  const people = addablePeople(tree, capacity.data.members)

  const add = (person: Identity) =>
    writes.save({ kind: 'member', person, capacity: { activities: withHoursPerDay([], defaultHours), daysOff: [] } })

  return (
    <>
      <span className="px-2 text-sm">
        Team capacity <span className="font-semibold tabular-nums">{hoursLabel(total)}</span>
      </span>
      <Picker
        label="person"
        editable
        options={people.map((person) => ({
          id: `person:${person.id}`,
          keywords: [firstNameFirst(person.displayName), person.uniqueName],
          content: <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />,
          checked: false,
          pick: () => add(person),
        }))}
        empty="Nobody else is assigned on the backlog"
        triggerClassName={cn(buttonVariants({ variant: 'outline' }), 'cursor-pointer')}
        contentClassName="w-72"
      >
        <Plus />
        Add person
      </Picker>
    </>
  )
}
