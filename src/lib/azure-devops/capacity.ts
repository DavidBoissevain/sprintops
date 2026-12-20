import { AzureDevOpsError, type Api } from './http.ts'
import type { Identity } from './people.ts'

export const capacityEndpoints = ({ urls: { team }, get, patch }: Api) => ({
  // A sprint's capacity. Only people with a record are listed: on a new sprint nobody
  // is (`spike/capacity-probe.mjs`, 2026-12-20).
  capacities: (iterationId: string) =>
    get<TeamCapacity>(`${team}/_apis/work/teamsettings/iterations/${encodeURIComponent(iterationId)}/capacities`),
  // Creates or replaces one person's record, for anyone with an identity id, not only
  // team members. `activities` can't be empty (400). Never retried (D35).
  updateCapacity: (iterationId: string, memberId: string, capacity: CapacityUpdate) =>
    patch<TeamMemberCapacity>(
      `${team}/_apis/work/teamsettings/iterations/${encodeURIComponent(iterationId)}/capacities/${encodeURIComponent(memberId)}`,
      capacity,
      'application/json',
    ),
  // A sprint without team days off can answer 404 rather than an empty list (2026-12-20).
  teamDaysOff: async (iterationId: string): Promise<{ daysOff: DateRange[] }> => {
    try {
      return await get<{ daysOff: DateRange[] }>(`${team}/_apis/work/teamsettings/iterations/${encodeURIComponent(iterationId)}/teamdaysoff`)
    } catch (error) {
      if (error instanceof AzureDevOpsError && error.status === 404) return { daysOff: [] }
      throw error
    }
  },
  // Replaces the sprint's team days off. Never retried (D35).
  updateTeamDaysOff: (iterationId: string, daysOff: DateRange[]) =>
    patch<{ daysOff: DateRange[] }>(
      `${team}/_apis/work/teamsettings/iterations/${encodeURIComponent(iterationId)}/teamdaysoff`,
      { daysOff },
      'application/json',
    ),
})

// First and last day, both at midnight UTC and both included. A range may span
// non-working days, which Azure DevOps doesn't count.
export interface DateRange {
  start: string
  end: string
}

// An empty `name` is Azure DevOps' "Unassigned" activity.
export interface CapacityActivity {
  name: string
  capacityPerDay: number
}

export interface TeamMemberCapacity {
  teamMember: Identity
  activities: CapacityActivity[]
  daysOff: DateRange[]
}

export interface CapacityUpdate {
  activities: CapacityActivity[]
  daysOff: DateRange[]
}

export interface TeamCapacity {
  teamMembers: TeamMemberCapacity[]
}
