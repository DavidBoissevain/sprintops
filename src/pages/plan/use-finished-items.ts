import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import type { Sprint } from '../../lib/sprint-dates.ts'
import { finishedKey, loadFinished, type FinishedClient, type FinishedScope } from './plan-api.ts'

// The finished Epics and Features in the sprints shown (D99). The bars stay while
// earlier sprints load.
export function useFinishedItems(client: FinishedClient & Pick<AzureDevOpsClient, 'teamKey'>, scope: FinishedScope, sprints: Sprint[]) {
  return useQuery({
    queryKey: finishedKey(client, sprints),
    queryFn: () => loadFinished(client, scope, sprints),
    placeholderData: keepPreviousData,
  })
}
