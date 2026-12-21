import { useQueries, useQuery } from '@tanstack/react-query'
import type { AzureDevOpsClient, Iteration } from '../../../lib/azure-devops.ts'
import type { Day } from '../../../lib/sprint-dates.ts'
import { statesQuery } from '../../backlog/item-dialog/use-item-details.ts'
import { sprintRange, type CapacityData } from '../capacity/capacity-logic.ts'
import type { Board } from '../taskboard-logic.ts'
import { burndownKey, loadSnapshots, type BurndownClient } from './burndown-api.ts'
import { burndownPoints, capacityLeft, chartDays, liveRemaining, openStates } from './burndown-logic.ts'

export type BurndownPageClient = BurndownClient & Pick<AzureDevOpsClient, 'workItemTypeStates'>

// Analytics runs a few minutes behind, and past days don't change.
const snapshotStaleTime = 5 * 60 * 1000

// The sprint's burndown (D87): its history from Analytics, and today's point from the
// board's tasks, so a change on the board shows at once. The capacity is the Capacity
// tab's, so a day off marked there shows here too.
export function useBurndown(client: BurndownPageClient, sprint: Iteration, board: Board | undefined, capacity: CapacityData | undefined, today: Day) {
  const range = sprintRange(sprint)
  const taskTypes = board?.taskTypes
  const started = range !== undefined && range.start <= today
  const snapshots = useQuery({
    queryKey: burndownKey(client, sprint.id),
    queryFn: () => loadSnapshots(client, sprint.path, taskTypes ?? []),
    enabled: started && taskTypes !== undefined,
    staleTime: snapshotStaleTime,
    // Analytics' refusal reaches us as a network error (see Burndown), and `retryOnReset`
    // already repeats those, so more retries only keep the tab loading longer (D88).
    retry: false,
  })
  const states = useQueries({
    queries: (taskTypes ?? []).map((type) => statesQuery(client, type)),
    combine: (results) => ({
      open: new Map(results.map((result, index) => [taskTypes?.[index] ?? '', openStates(result.data ?? [])])),
      pending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? undefined,
    }),
  })

  const ready = range && board && capacity && !states.pending && (!started || snapshots.data)
  const days = ready ? chartDays(range.start, range.end, capacity) : []
  const points = ready
    ? burndownPoints({
        days,
        end: range.end,
        capacity: capacityLeft(days, capacity),
        snapshots: snapshots.data ?? [],
        live: liveRemaining(board.tasks, states.open),
        today,
      })
    : undefined
  return { points, snapshotsError: snapshots.error ?? undefined, statesError: states.error }
}
