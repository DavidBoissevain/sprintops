import { retryOnReset, type AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { dayOfDateSK } from './burndown-logic.ts'

export type BurndownClient = Pick<AzureDevOpsClient, 'teamKey' | 'burndownSnapshots'>

// Every sprint's burndown history of the team; the sprint's id comes last.
export const burndownKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, iterationId?: string) =>
  iterationId ? ['burndown', ...client.teamKey, iterationId] : ['burndown', ...client.teamKey]

// The work left on the team's open tasks at the end of each day of the sprint, from
// Analytics (D87). Days without an open task are missing.
export async function loadSnapshots(client: BurndownClient, iterationPath: string, taskTypes: string[]) {
  const { value } = await retryOnReset(() => client.burndownSnapshots(iterationPath, taskTypes))
  return value.map(({ DateSK, Remaining }) => ({ day: dayOfDateSK(DateSK), remaining: Remaining ?? 0 }))
}
