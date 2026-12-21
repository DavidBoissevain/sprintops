import { retryOnReset, type AzureDevOpsClient } from './azure-devops.ts'
import { getSession, pickStartTeam } from './host.ts'

export interface TeamRef {
  project: string
  team: string
}

export type TeamsClient = Pick<AzureDevOpsClient, 'projects' | 'projectTeams'>

const storageKey = 'sprintops.team'
const lastTeamsKey = 'sprintops.project-teams'
export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

// Every team the PAT can see, sorted by project, then team: one call for the
// projects, then one per project.
export async function loadTeams(client: TeamsClient): Promise<TeamRef[]> {
  const { value: projects } = await retryOnReset(() => client.projects())
  const perProject = await Promise.all(
    projects.map(async (project) => {
      const { value: teams } = await retryOnReset(() => client.projectTeams(project.id))
      return teams.map((team) => ({ project: project.name, team: team.name }))
    }),
  )
  return perProject.flat().sort((a, b) => byName(a.project, b.project) || byName(a.team, b.team))
}

export function groupByProject(teams: TeamRef[]) {
  const groups = new Map<string, TeamRef[]>()
  for (const team of teams) {
    const group = groups.get(team.project)
    if (group) group.push(team)
    else groups.set(team.project, [team])
  }
  return [...groups].map(([project, teams]) => ({ project, teams }))
}

// A project or team named '.' or '..' would lead request URLs out of the team or
// the organization. Azure DevOps refuses such names, so only a crafted address has one.
export const isUsableName = (name: string) => name !== '' && name !== '.' && name !== '..'

export const isSameTeam =(a: TeamRef, b: TeamRef) => a.project === b.project && a.team === b.team

// "Team Asset Data" gives "AD": a leading "Team" says nothing, and
// punctuation such as brackets is skipped.
export function teamInitials(name: string) {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const meaningful = words.length > 1 && words[0].toLowerCase() === 'team' ? words.slice(1) : words
  return meaningful
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}

const defaultTeam = (): TeamRef => {
  const { connection } = getSession()
  return { project: connection.project, team: connection.team }
}

// The team chosen in this browser, or until one is chosen the one in src/config.ts,
// or inside Azure DevOps the one Azure DevOps gives.
export function loadSelectedTeam(): TeamRef {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (
      saved &&
      typeof saved === 'object' &&
      'project' in saved &&
      'team' in saved &&
      typeof saved.project === 'string' &&
      typeof saved.team === 'string' &&
      isUsableName(saved.project) &&
      isUsableName(saved.team)
    ) {
      return { project: saved.project, team: saved.team }
    }
  } catch {
    // Unreadable or unavailable storage falls back to the configured team.
  }
  return defaultTeam()
}

// The team the app opens on. Inside Azure DevOps that is in the project it was opened from (D84).
export function loadStartTeam(): TeamRef {
  const { connection, navigation } = getSession()
  return navigation ? pickStartTeam(connection, loadSelectedTeam()) : loadSelectedTeam()
}

export function saveSelectedTeam(team: TeamRef) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ project: team.project, team: team.team }))
  } catch {
    // Storage is unavailable, so the choice lasts until the page reloads.
  }
}

// The team last opened in each project, by project name, for the home page (D65).
export function loadLastTeams(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(lastTeamsKey) ?? 'null')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    return Object.fromEntries(
      Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''),
    )
  } catch {
    return {}
  }
}

export function saveLastTeam(team: TeamRef) {
  try {
    localStorage.setItem(lastTeamsKey, JSON.stringify({ ...loadLastTeams(), [team.project]: team.team }))
  } catch {
    // Storage is unavailable, so the home page falls back to your first team.
  }
}
