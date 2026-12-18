import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { projectRows, type SprintRow } from './sprints-logic.ts'

export type SprintsClient = Pick<AzureDevOpsClient, 'iterationNode' | 'teams' | 'teamIterations' | 'teamKey'>

export interface SprintsData {
  // Every sprint in the project, by start date, with the teams that use it.
  sprints: SprintRow[]
  // The project's teams, by name.
  teams: string[]
  // Some teams' sprints couldn't be read, so they may look unused by them.
  incomplete: string[]
}

// Deep enough for any iteration tree seen so far; KOS and AssetDegeneratie are flat.
const treeDepth = 10

export const sprintsKey = (client: Pick<AzureDevOpsClient, 'teamKey'>) => ['sprints', client.teamKey[0]] as const

// The project's sprints and which team uses which (D77): the iteration tree, and one
// read per team (6 in KOS).
export async function loadSprints(client: SprintsClient): Promise<SprintsData> {
  const [project] = client.teamKey
  const [root, teams] = await Promise.all([
    retryOnReset(() => client.iterationNode('', treeDepth)),
    retryOnReset(() => client.teams()),
  ])
  const names = teams.value.map((team) => team.name).sort((a, b) => a.localeCompare(b))
  const results = await Promise.allSettled(names.map((name) => retryOnReset(() => client.teamIterations(name))))

  const usedBy: Record<string, string[]> = {}
  results.forEach((result, index) => {
    if (result.status !== 'fulfilled') return
    for (const iteration of result.value.value) (usedBy[iteration.id] ??= []).push(names[index])
  })

  return {
    sprints: projectRows(root, project, usedBy),
    teams: names,
    incomplete: names.filter((_, index) => results[index].status === 'rejected'),
  }
}
