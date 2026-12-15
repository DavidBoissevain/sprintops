import type { Plan, PlanCreate, PlanMarker, PlanUpdate } from '../../lib/azure-devops.ts'
import { dayOf, isoOf, type Day } from './plan-layout.ts'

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

export const isRevisionConflict = (message: string | undefined) => /VS403179/.test(message ?? '')
