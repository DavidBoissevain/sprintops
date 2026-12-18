import type { Plan, PlanCreate, PlanMarker, PlanSummary, PlanUpdate } from '../../lib/azure-devops.ts'
import { dayOf, isoOf, type Day } from '../../lib/sprint-dates.ts'

// Azure DevOps refuses a marker label of 50 characters or more (checked 2026-12-14).
export const milestoneLabelMax = 49

export const milestoneColours = ['#E87025', '#2E7DD2', '#339947', '#D13C3C', '#8A4FC8', '#5F6B7A']

export interface Milestone {
  label: string
  day: Day
  color: string
}

export const toMilestones = (plan: Plan | undefined): Milestone[] =>
  (plan?.properties.markers ?? []).map(({ label, date, color }) => ({ label, day: dayOf(date), color })).sort((a, b) => a.day - b.day)

const toMarker = ({ label, day, color }: Milestone): PlanMarker => ({ label: label.slice(0, milestoneLabelMax), date: isoOf(day), color })

// The whole plan goes back with only its markers changed, and the revision it
// was read at, so a plan changed elsewhere meanwhile is refused (VS403179)
// instead of overwritten.
export function milestonesUpdate(plan: Plan, milestones: Milestone[]): PlanUpdate {
  return {
    name: plan.name,
    description: plan.description,
    revision: plan.revision,
    properties: { ...plan.properties, markers: milestones.map(toMarker) },
  }
}

// A plan of the team's Features, to hold its milestones when it has no plan yet.
// Markers can't be sent here: Azure DevOps only keeps them from an update.
export function newMilestonePlan(teamName: string, teamId: string): PlanCreate {
  return {
    name: `${teamName} delivery plan`,
    type: 'deliveryTimelineView',
    description: 'Holds the milestones of the SprintWorks delivery plan.',
    properties: { teamBacklogMappings: [{ teamId, categoryReferenceName: 'Microsoft.FeatureCategory' }] },
  }
}

export const includesTeam = (plan: Plan | undefined, teamId: string | undefined) =>
  !!teamId && !!plan?.properties.teamBacklogMappings?.some((mapping) => mapping.teamId === teamId)

// The plan a team's milestones come from when none was picked in this browser,
// so the whole team sees the same ones (David, 2026-12-16): the plan "Create a
// plan for this team" makes, else the one plan that includes the team. With
// several, none until someone picks. `details` is undefined while still loading.
export function defaultMilestonePlan(
  plans: PlanSummary[] | undefined,
  teamName: string,
  teamId: string | undefined,
  details: (Plan | undefined)[] | undefined,
): string | undefined {
  const own = plans?.find((plan) => plan.name === newMilestonePlan(teamName, '').name)
  if (own) return own.id
  const mine = details?.filter((plan): plan is Plan => includesTeam(plan, teamId)) ?? []
  return mine.length === 1 ? mine[0].id : undefined
}

export const isRevisionConflict = (message: string | undefined) => /VS403179/.test(message ?? '')
