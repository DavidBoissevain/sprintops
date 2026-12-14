import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { byName, type TeamRef } from '../../lib/teams.ts'

export type HomeClient = Pick<AzureDevOpsClient, 'projects' | 'projectTeams'>

export interface HomeProject {
  id: string
  name: string
  description: string
  // The teams you're in here, A–Z. Empty puts the project under "Other projects".
  myTeams: string[]
}

// Every project the PAT can see, each with the teams you're in: one call for the
// projects, then one per project (D65).
export async function loadHome(client: HomeClient): Promise<HomeProject[]> {
  const { value: projects } = await retryOnReset(() => client.projects())
  return Promise.all(
    projects.map(async (project) => {
      const { value: teams } = await retryOnReset(() => client.projectTeams(project.id, { mine: true }))
      return {
        id: project.id,
        name: project.name,
        description: project.description?.trim() ?? '',
        myTeams: teams.map((team) => team.name).sort(byName),
      }
    }),
  )
}

// Projects whose name contains the search, split into yours and the rest, each A–Z.
// Yours: you're in one of its teams, or you've opened it in this app (D66).
export function arrangeProjects(projects: HomeProject[], search = '', lastTeams: Record<string, string> = {}) {
  const query = search.trim().toLowerCase()
  const shown = projects
    .filter((project) => project.name.toLowerCase().includes(query))
    .sort((a, b) => byName(a.name, b.name))
  const isMine = (project: HomeProject) => project.myTeams.length > 0 || project.name in lastTeams
  return {
    mine: shown.filter(isMine),
    others: shown.filter((project) => !isMine(project)),
  }
}

// The team whose backlog opens: the one you last used here if you're still in it,
// else your first team, else the project's default team (D64).
export function teamToOpen(
  project: HomeProject,
  lastTeams: Record<string, string>,
  defaultTeam?: string,
): TeamRef | undefined {
  const last = lastTeams[project.name]
  const team = (last && project.myTeams.includes(last) ? last : project.myTeams[0]) ?? defaultTeam
  return team ? { project: project.name, team } : undefined
}
