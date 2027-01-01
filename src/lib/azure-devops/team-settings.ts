import { apiVersion, type Api } from './http.ts'

export const teamSettingsEndpoints = ({ connection, urls: { team, teamUrl }, send, get, post }: Api) => ({
  backlogConfiguration: () => get<BacklogConfiguration>(`${team}/_apis/work/backlogconfiguration`),
  teamFieldValues: () => get<TeamFieldValues>(`${team}/_apis/work/teamsettings/teamfieldvalues`),
  teamSettings: () => get<TeamSettings>(`${team}/_apis/work/teamsettings`),
  iterations: () => get<{ value: Iteration[] }>(`${team}/_apis/work/teamsettings/iterations`),
  // `id` is the node's `identifier`. Another team of the project can be named; a
  // PAT that can edit its settings may change them (checked 2026-12-18).
  addTeamIteration: (id: string, teamName = connection.team) =>
    post<Iteration>(`${teamUrl(teamName)}/_apis/work/teamsettings/iterations`, { id }),
  // The sprint stays in the project, with its items; only that team stops using it.
  removeTeamIteration: async (id: string, teamName = connection.team) => {
    await send(`${teamUrl(teamName)}/_apis/work/teamsettings/iterations/${encodeURIComponent(id)}?${apiVersion}`, { method: 'DELETE' })
  },
  // A team of this project's sprints, to show which team uses which sprint.
  teamIterations: (teamName: string) => get<{ value: Iteration[] }>(`${teamUrl(teamName)}/_apis/work/teamsettings/iterations`),
})

export interface BacklogLevel {
  name: string
  rank: number
  workItemTypes: { name: string }[]
  // The type a new item at this level gets.
  defaultWorkItemType?: { name: string }
}

export interface BacklogConfiguration {
  portfolioBacklogs: BacklogLevel[]
  requirementBacklog: BacklogLevel
  // Tasks, and Bugs when the team manages bugs with tasks.
  taskBacklog?: BacklogLevel
  backlogFields: { typeFields: { Order: string; Effort: string } }
  // Each type's states with their category: Proposed, InProgress, Resolved or Completed.
  workItemTypeMappedStates?: { workItemTypeName: string; states: Record<string, string> }[]
}

export interface TeamFieldValue {
  value: string
  includeChildren: boolean
}

export interface TeamFieldValues {
  // The area a new item gets.
  defaultValue: string
  values: TeamFieldValue[]
}

// `path` is empty for the root iteration, whose `name` is then its path.
export interface TeamSettingsIteration {
  name: string
  path: string
}

export interface TeamSettings {
  backlogIteration: TeamSettingsIteration
  // The iteration a new item gets, when the team has chosen one.
  defaultIteration?: TeamSettingsIteration | null
  // Lower-case day names, such as "monday".
  workingDays?: string[]
}

export interface Iteration {
  id: string
  name: string
  path: string
  attributes: { startDate?: string; finishDate?: string; timeFrame?: 'past' | 'current' | 'future' }
}
