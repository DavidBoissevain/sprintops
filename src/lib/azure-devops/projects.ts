import { apiVersion, type Api } from './http.ts'
import type { Identity } from './people.ts'

export const projectEndpoints = ({ connection, urls: { organization }, request }: Api) => ({
  // `/_apis/teams` across the organization returns 401 for an organization-scoped
  // PAT, so teams are listed per project.
  projects: () => request<{ value: Project[] }>(`${organization}/_apis/projects?$top=500&${apiVersion}`),
  // `mine` gives only the teams you're in, directly or through a group (D65).
  projectTeams: (projectId: string, { mine = false }: { mine?: boolean } = {}) =>
    request<{ value: Team[] }>(
      `${organization}/_apis/projects/${encodeURIComponent(projectId)}/teams?$top=500${mine ? '&$mine=true' : ''}&${apiVersion}`,
    ),
  // Only the single project carries its default team; the list doesn't.
  project: (projectId: string) =>
    request<ProjectDetails>(`${organization}/_apis/projects/${encodeURIComponent(projectId)}?${apiVersion}`),
  // The team itself, for its id, which a Delivery Plan refers to.
  team: () => request<Team>(`${organization}/_apis/projects/${encodeURIComponent(connection.project)}/teams/${encodeURIComponent(connection.team)}?${apiVersion}`),
  // The teams of this project.
  teams: () => request<{ value: Team[] }>(`${organization}/_apis/projects/${encodeURIComponent(connection.project)}/teams?$top=500&${apiVersion}`),
  // The team's direct members only: people in it through a group aren't listed (D65).
  teamMembers: () =>
    request<{ value: TeamMember[] }>(
      `${organization}/_apis/projects/${encodeURIComponent(connection.project)}/teams/${encodeURIComponent(connection.team)}/members?$top=500&${apiVersion}`,
    ),
})

export interface Project {
  id: string
  name: string
  description?: string
}

export interface ProjectDetails extends Project {
  defaultTeam?: Team
}

export interface Team {
  id: string
  name: string
}

// A team's members can be groups, marked `isContainer` (2026-12-20).
export interface TeamMember {
  identity: Identity & { isContainer?: boolean }
}
