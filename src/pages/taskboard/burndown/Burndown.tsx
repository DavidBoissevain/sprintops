import type { UseQueryResult } from '@tanstack/react-query'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { AzureDevOpsError, type Iteration } from '../../../lib/azure-devops.ts'
import { isExtensionBuild } from '../../../lib/host.ts'
import { todayOf } from '../../../lib/sprint-dates.ts'
import { reasonOf } from '../../backlog/backlog-api.ts'
import { sprintRange, type CapacityData } from '../capacity/capacity-logic.ts'
import type { Board } from '../taskboard-logic.ts'
import { burndownSummary } from './burndown-logic.ts'
import { BurndownStats } from './BurndownStats.tsx'
import { useBurndown, type BurndownPageClient } from './use-burndown.ts'

// Recharts loads with the tab, so the other pages don't pay for it.
const BurndownChart = lazy(() => import('./BurndownChart.tsx'))

const loading = <p className="p-3 text-muted-foreground">Loading the burndown…</p>

// The extension asks for the Analytics scope itself, so there only the permission can be missing.
const refusalCause = isExtensionBuild
  ? 'You may not have the View analytics permission in this project.'
  : 'The personal access token needs the Analytics (Read) scope.'

// A failure in the chart, or in loading it, shows in place of a white page.
class ChartBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <p role="alert" className="p-3">
        Could not show the burndown: {this.state.error.message}
      </p>
    )
  }
}

interface BurndownProps {
  client: BurndownPageClient
  sprint: Iteration
  // The Board tab's query, for today's point and the task types.
  board: UseQueryResult<Board>
  // The Capacity tab's query.
  capacity: UseQueryResult<CapacityData>
}

// The Burndown tab (D87, D89): three numbers above the chart, with no settings.
export function Burndown({ client, sprint, board, capacity }: BurndownProps) {
  const today = todayOf()
  const { points, snapshotsError, statesError } = useBurndown(client, sprint, board.data, capacity.data, today)

  if (!sprintRange(sprint)) return <p className="p-3 text-muted-foreground">{sprint.name} has no dates, so it has no burndown.</p>
  // Analytics refuses a token without the Analytics (Read) scope, while the rest works.
  if (snapshotsError instanceof AzureDevOpsError && snapshotsError.status === 401) {
    return (
      <p role="alert" className="p-3">
        Could not load the burndown: Azure DevOps Analytics refused access. {refusalCause}
      </p>
    )
  }
  // Analytics' 401 has no CORS headers, so the browser hides it and fetch fails as if the
  // network did. It can't be told from a real network failure, so the message names both (D88).
  if (snapshotsError instanceof TypeError) {
    return (
      <p role="alert" className="p-3">
        Could not reach Azure DevOps Analytics. If the other tabs load, Analytics most likely refused access. {refusalCause}
      </p>
    )
  }
  const error = board.error ?? capacity.error ?? snapshotsError ?? statesError
  if (error) {
    return (
      <p role="alert" className="p-3">
        Could not load the burndown: {reasonOf(error)}
      </p>
    )
  }
  if (!points) return loading
  const summary = burndownSummary(points)

  // The numbers sit outside Suspense, so they show before Recharts has loaded (D89).
  return (
    <>
      {summary && <BurndownStats summary={summary} today={today} />}
      <ChartBoundary>
        <Suspense fallback={loading}>
          <BurndownChart points={points} today={today} />
        </Suspense>
      </ChartBoundary>
    </>
  )
}
