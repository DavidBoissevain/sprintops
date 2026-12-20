import { ChevronsLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatDay, type Sprint } from '../../lib/sprint-dates.ts'
import { columnWidth } from './plan-geometry.ts'
import { formatPercent } from './plan-layout.ts'
import type { useCreateSprint } from './use-create-sprint.ts'

interface PlanSprintHeaderProps {
  sprints: Sprint[]
  today: number
  // The team's time planned per sprint, by sprint key.
  totals: Record<string, number>
  hasEarlier: boolean
  onEarlier: () => void
  // Only the next sprint can be created, so upcoming sprints keep following on.
  nextSprint: Sprint | undefined
  createSprint: ReturnType<typeof useCreateSprint>
}

// The sprints' names and dates over the plan's columns.
export function PlanSprintHeader({ sprints, today, totals, hasEarlier, onEarlier, nextSprint, createSprint }: PlanSprintHeaderProps) {
  return (
    <div className="flex">
      {sprints.map((sprint, index) => {
        const current = sprint.start <= today && today <= sprint.end
        const upcoming = !sprint.iteration
        return (
          <div
            key={sprint.key}
            className={cn(
              'flex h-14 shrink-0 flex-col justify-center gap-0.5 border-l px-3 first:border-l-0',
              current && 'bg-primary/5',
              upcoming && 'bg-[repeating-linear-gradient(135deg,transparent_0_7px,var(--border)_7px_8px)]',
            )}
            style={{ width: columnWidth }}
          >
            <div className="flex items-center gap-2">
              {index === 0 && hasEarlier && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="-ml-1.5 text-muted-foreground"
                  aria-label="Show three earlier sprints"
                  title="Show three earlier sprints"
                  onClick={onEarlier}
                >
                  <ChevronsLeft />
                </Button>
              )}
              <span className={cn('truncate text-base font-semibold', current && 'text-primary', upcoming && 'text-muted-foreground')}>
                {sprint.name}
              </span>
              {totals[sprint.key] !== undefined && <SprintTotal total={totals[sprint.key]} />}
              {sprint === nextSprint && (
                <Button
                  variant="outline"
                  size="xs"
                  className="ml-auto bg-background"
                  disabled={createSprint.isPending}
                  title={`Create ${sprint.name} (${formatDay(sprint.start)} – ${formatDay(sprint.end)}) in Azure DevOps and add it to this team`}
                  onClick={() => createSprint.mutate(sprint)}
                >
                  <Plus />
                  {createSprint.isPending ? 'Creating…' : 'Create'}
                </Button>
              )}
            </div>
            <span className="truncate text-xs text-muted-foreground">
              {formatDay(sprint.start)} – {formatDay(sprint.end)}
              {current && ' · now'}
              {upcoming && ' · not created'}
            </span>
          </div>
        )
      })}
    </div>
  )
}

// The team's time planned in a sprint, from the bars' percentages. Over 100% warns.
function SprintTotal({ total }: { total: number }) {
  const over = total > 100
  return (
    <span
      title={over ? 'More than all of the team’s time' : 'Share of the team’s time planned'}
      className={cn(
        'shrink-0 rounded-full px-1.5 text-[0.6875rem] leading-4 font-semibold tabular-nums',
        over
          ? 'bg-destructive/15 text-destructive'
          : total === 100
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
            : 'bg-muted text-muted-foreground',
      )}
    >
      {formatPercent(total)}
    </span>
  )
}
