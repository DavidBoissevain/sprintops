import { ChevronsLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatDay, type Sprint } from '../../lib/sprint-dates.ts'
import { formatPercent } from './plan-layout.ts'
import type { useCreateSprint } from './use-create-sprint.ts'

// Narrower than this, a sprint has no room for its name, total and Create button on one line.
const narrowWidth = 150

interface PlanSprintHeaderProps {
  sprints: Sprint[]
  columnWidth: number
  today: number
  // The team's time planned per sprint, by sprint key.
  totals: Record<string, number>
  hasEarlier: boolean
  onEarlier: () => void
  // Only the next sprint can be created, so upcoming sprints keep following on.
  nextSprint: Sprint | undefined
  createSprint: ReturnType<typeof useCreateSprint>
}

// The sprints' names and dates over the plan's columns. Zoomed out, a sprint's
// total takes the place of its dates, which are in its tooltip.
export function PlanSprintHeader({
  sprints,
  columnWidth,
  today,
  totals,
  hasEarlier,
  onEarlier,
  nextSprint,
  createSprint,
}: PlanSprintHeaderProps) {
  const narrow = columnWidth < narrowWidth
  return (
    <div className="flex">
      {sprints.map((sprint, index) => {
        const current = sprint.start <= today && today <= sprint.end
        const past = sprint.end < today
        const upcoming = !sprint.iteration
        const dates = `${formatDay(sprint.start)} – ${formatDay(sprint.end)}`
        const total = totals[sprint.key]
        const createLabel = createSprint.isPending ? 'Creating…' : 'Create'
        return (
          <div
            key={sprint.key}
            title={narrow ? `${sprint.name}\n${dates}` : undefined}
            className={cn(
              'flex h-14 shrink-0 flex-col justify-center gap-0.5 border-l first:border-l-0',
              narrow ? 'px-1.5' : 'px-3',
              current && 'bg-primary/5',
              past && 'bg-foreground/8',
              upcoming && 'bg-[repeating-linear-gradient(135deg,transparent_0_7px,var(--border)_7px_8px)]',
            )}
            style={{ width: columnWidth }}
          >
            <div className={cn('flex items-center', narrow ? 'gap-1' : 'gap-2')}>
              {index === 0 && hasEarlier && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className={cn('text-muted-foreground', narrow ? '-ml-1' : '-ml-1.5')}
                  aria-label="Show three earlier sprints"
                  title="Show three earlier sprints"
                  onClick={onEarlier}
                >
                  <ChevronsLeft />
                </Button>
              )}
              <span
                className={cn(
                  'truncate font-semibold',
                  narrow ? 'text-sm' : 'text-base',
                  current && 'text-primary',
                  upcoming && 'text-muted-foreground',
                )}
              >
                {sprint.name}
              </span>
              {!narrow && total !== undefined && <SprintTotal total={total} />}
              {sprint === nextSprint && (
                <Button
                  variant="outline"
                  size={narrow ? 'icon-xs' : 'xs'}
                  className="ml-auto bg-background"
                  disabled={createSprint.isPending}
                  aria-label={narrow ? createLabel : undefined}
                  title={`Create ${sprint.name} (${dates}) in Azure DevOps and add it to this team`}
                  onClick={() => createSprint.mutate(sprint)}
                >
                  <Plus />
                  {!narrow && createLabel}
                </Button>
              )}
            </div>
            {narrow && total !== undefined ? (
              <span className="flex">
                <SprintTotal total={total} />
              </span>
            ) : (
              <span className="truncate text-xs text-muted-foreground">
                {dates}
                {current && ' · now'}
                {upcoming && ' · not created'}
              </span>
            )}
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
