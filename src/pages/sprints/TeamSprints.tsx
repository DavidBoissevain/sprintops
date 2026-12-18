import { Check } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { formatRange, type Day } from '../../lib/sprint-dates.ts'
import { EarlierRow, Incomplete } from './ProjectSprints.tsx'
import type { SprintsData } from './sprints-api.ts'
import { isCurrent, isPast, teamOrder, tickChanges, type SprintRow } from './sprints-logic.ts'
import { useTeamAssign } from './use-team-assign.ts'

interface TeamSprintsProps {
  client: AzureDevOpsClient
  data: SprintsData
  rows: SprintRow[]
  today: Day
  folded: number
  showEarlier: boolean
  onShowEarlier: (show: boolean) => void
  // The sprint to scroll to and light up, from "Assign teams".
  focus?: { id: string; times: number }
}

// Cells carry the row's background, so the sticky first column covers what scrolls
// under it.
const cellBackground = (current: boolean) =>
  cn(
    'bg-background group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]',
    current && 'bg-[color-mix(in_oklab,var(--primary)_5%,var(--background))]',
  )

const lit = 'color-mix(in oklab, var(--primary) 18%, var(--background))'

// Which team uses which sprint: a tick per sprint and team (D77). Shift-click ticks
// or unticks the range from the last click in the same team's column.
export function TeamSprints({ client, data, rows, today, folded, showEarlier, onShowEarlier, focus }: TeamSprintsProps) {
  const [, myTeam] = client.teamKey
  const assign = useTeamAssign(client)
  const teams = teamOrder(data.teams, myTeam)
  const [anchor, setAnchor] = useState<{ id: string; team: string }>()
  const scroller = useRef<HTMLDivElement>(null)
  const shown = showEarlier ? rows : rows.slice(folded)
  const columns = teams.length + 3

  // Scrolls to the sprint "Assign teams" was clicked for and lights it up briefly.
  useEffect(() => {
    if (!focus) return
    const row = scroller.current?.querySelector<HTMLElement>(`[data-sprint="${CSS.escape(focus.id)}"]`)
    row?.scrollIntoView({ block: 'center' })
    row?.querySelectorAll('td').forEach((cell) => cell.animate([{ backgroundColor: lit }, { backgroundColor: lit, offset: 0.3 }, {}], { duration: 1600, easing: 'ease-out' }))
  }, [focus])

  function tick(event: MouseEvent, row: SprintRow, team: string) {
    const changes = tickChanges(rows, team, row.id, today, event.shiftKey ? anchor : undefined)
    setAnchor({ id: row.id, team })
    if (changes.length) assign.mutate(changes)
  }

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-3 px-3">
        <Incomplete teams={data.incomplete} />
        <span className="ml-auto text-xs text-muted-foreground">
          <kbd className="mr-1 rounded border border-b-2 px-1 font-sans">⇧ Shift</kbd>
          click to tick a range
        </span>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto border-t bg-background md:rounded-lg md:border md:shadow-sm">
        <table className="min-w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20">
            <tr className="text-left text-xs font-medium text-muted-foreground">
              <th className="sticky left-0 z-10 h-12 w-40 min-w-40 border-b bg-background pl-4 font-medium">Sprint</th>
              <th className="w-44 min-w-44 border-r border-b bg-background px-2 font-medium">Dates</th>
              {teams.map((team) => (
                <th key={team} title={team} className="max-w-48 min-w-24 border-b bg-background px-3 text-center font-medium">
                  <span className={cn('line-clamp-2 text-sm text-foreground', data.incomplete.includes(team) && 'text-muted-foreground')}>
                    {team}
                    {team === myTeam && <span aria-label="(your team)" className="ml-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" />}
                  </span>
                </th>
              ))}
              <th className="border-b bg-background" />
            </tr>
          </thead>
          <tbody>
            <EarlierRow folded={folded} showEarlier={showEarlier} onShowEarlier={onShowEarlier} columns={columns} />
            {shown.map((row) => {
              const current = isCurrent(row, today)
              const past = isPast(row, today)
              const background = cellBackground(current)
              return (
                <tr key={row.id} data-sprint={row.id} className={cn('group', past && 'text-muted-foreground')}>
                  <td className={cn('sticky left-0 z-10 h-10 border-b pr-2 pl-4', background)}>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={cn('truncate', !past && 'font-medium')}>{row.name}</span>
                      {current && <span className="shrink-0 rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary">Current</span>}
                    </div>
                  </td>
                  <td className={cn('border-r border-b px-2 whitespace-nowrap tabular-nums', !past && 'text-muted-foreground', background)}>
                    {row.start !== undefined && row.end !== undefined ? formatRange(row.start, row.end) : 'No dates'}
                  </td>
                  {teams.map((team) => {
                    const on = row.teams.includes(team)
                    // A past sprint can't be unticked; it can still be ticked.
                    const locked = on && past
                    return (
                      <td key={team} className={cn('border-b p-0', background)}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${team} uses ${row.name}`}
                          title={locked ? 'A past sprint stays with its teams' : undefined}
                          disabled={data.incomplete.includes(team) || locked}
                          onMouseDown={(event) => event.shiftKey && event.preventDefault()}
                          onClick={(event) => tick(event, row, team)}
                          className={cn(
                            'group/tick grid h-10 w-full cursor-pointer place-items-center outline-none disabled:cursor-not-allowed',
                            data.incomplete.includes(team) && 'opacity-40',
                          )}
                        >
                          <span
                            className={cn(
                              'grid size-[18px] place-items-center rounded-[5px] border-[1.5px] border-input transition-colors group-hover/tick:border-foreground/40 group-focus-visible/tick:ring-3 group-focus-visible/tick:ring-ring/50 dark:bg-input/30',
                              on && 'border-primary bg-primary text-primary-foreground group-hover/tick:border-primary dark:bg-primary',
                              on && past && 'border-transparent bg-primary/45 dark:bg-primary/45',
                            )}
                          >
                            {on && <Check className="size-3" strokeWidth={3} />}
                          </span>
                        </button>
                      </td>
                    )
                  })}
                  <td className={cn('border-b', background)} />
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
