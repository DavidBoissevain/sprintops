import type { Api } from './http.ts'

// Delivery Plans keep the milestones (markers). Data of our own on a plan is dropped (checked 2026-12-14).
export const planEndpoints = ({ urls: { project }, get, post, write }: Api) => ({
  plans: () => get<{ value: PlanSummary[] }>(`${project}/_apis/work/plans`),
  plan: (id: string) => get<Plan>(`${project}/_apis/work/plans/${encodeURIComponent(id)}`),
  // A save with an outdated `revision` is refused with VS403179.
  updatePlan: (id: string, plan: PlanUpdate) => write<Plan>('PUT', `${project}/_apis/work/plans/${encodeURIComponent(id)}`, plan, 'application/json'),
  // Markers sent here are dropped: they are only saved by an update.
  createPlan: (plan: PlanCreate) => post<Plan>(`${project}/_apis/work/plans`, plan),
})

export interface PlanSummary {
  id: string
  name: string
}

// A milestone on a Delivery Plan. The label must be under 50 characters.
export interface PlanMarker {
  date: string
  label: string
  color: string
}

export interface PlanProperties {
  teamBacklogMappings?: { teamId: string; categoryReferenceName: string }[]
  markers?: PlanMarker[]
  [other: string]: unknown
}

export interface Plan extends PlanSummary {
  description?: string
  revision: number
  properties: PlanProperties
}

export interface PlanUpdate {
  name: string
  description?: string
  revision: number
  properties: PlanProperties
}

export interface PlanCreate {
  name: string
  type: 'deliveryTimelineView'
  description?: string
  properties: PlanProperties
}
