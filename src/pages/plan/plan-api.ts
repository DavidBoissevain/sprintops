import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { keyOf, type Sprint } from '../../lib/sprint-dates.ts'
import { batchSize, inAreas, quoteList, targetDateField, toItem, type Backlog } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'

// Removed items stay off the plan, as in Azure DevOps' own (checked 2026-12-27).
const finishedStates = ['Done', 'Closed']

export type FinishedClient = Pick<AzureDevOpsClient, 'queryIds' | 'workItems'>

// What loading the finished items takes from the backlog.
export type FinishedScope = Pick<Backlog, 'portfolioTypes' | 'areas' | 'fields' | 'extraFields' | 'orderField'>

// Starts with the backlog's key, so every change that reloads the backlog reloads these too.
export const finishedKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, sprints: Sprint[]) => ['backlog', ...client.teamKey, 'finished', sprints[0]?.key]

// The finished Epics and Features that can show in `sprints` (D99): those in one of
// them, or with a target date from the first one on. Nothing to ask without any.
export function finishedQuery({ portfolioTypes, areas, fields }: Pick<FinishedScope, 'portfolioTypes' | 'areas' | 'fields'>, sprints: Sprint[]) {
  if (sprints.length === 0 || portfolioTypes.length === 0) return undefined
  const paths = sprints.flatMap(({ iteration }) => (iteration ? [iteration.path] : []))
  const places = [
    ...(paths.length > 0 ? [`[System.IterationPath] IN (${quoteList(paths)})`] : []),
    // A day early, as a date can be stored as 23:00 the evening before.
    ...(fields.includes(targetDateField) ? [`[${targetDateField}] >= '${keyOf(sprints[0].start - 1)}'`] : []),
  ]
  if (places.length === 0) return undefined
  return `SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] IN (${quoteList(portfolioTypes)}) AND [System.State] IN (${quoteList(finishedStates)}) AND ${inAreas(areas)} AND (${places.join(' OR ')})`
}

export async function loadFinished(client: FinishedClient, scope: FinishedScope, sprints: Sprint[]): Promise<BacklogNode[]> {
  const query = finishedQuery(scope, sprints)
  if (!query) return []
  const { workItems } = await retryOnReset(() => client.queryIds(query))
  const ids = workItems.map(({ id }) => id)
  const batches = []
  for (let start = 0; start < ids.length; start += batchSize) {
    batches.push(retryOnReset(() => client.workItems(ids.slice(start, start + batchSize), scope.fields)))
  }
  const results = await Promise.all(batches)
  return results.flatMap(({ value }) => value.map((workItem) => ({ ...toItem(workItem, scope.orderField, scope.extraFields), children: [] })))
}
