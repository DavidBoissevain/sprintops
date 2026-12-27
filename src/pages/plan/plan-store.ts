import type { HostDocuments } from '../../lib/extension-data.ts'
import { applyPatches, emptyPlan, isEmptyPlan, parseStored, toStored, type PlanDocument, type PlanPatch } from './plan-document.ts'
import {
  loadAllocations,
  loadColours,
  loadMilestonePlan,
  loadRows,
  saveAllocations,
  saveColours,
  saveMilestonePlan,
  saveRows,
} from './plan-storage.ts'

export const planCollection = 'plans'

// Where one team's plan document is kept.
export interface PlanStore {
  load(): Promise<PlanDocument>
  // Gives the plan as saved, with what others changed in the meantime.
  save(patches: PlanPatch[]): Promise<PlanDocument>
}

const loadLocal = (team: string): PlanDocument => ({
  rows: loadRows(team),
  allocations: loadAllocations(team),
  colours: loadColours(),
  milestonePlan: loadMilestonePlan(team),
})

// Outside Azure DevOps: this browser, where colours are for all teams.
export const localPlanStore = (team: string): PlanStore => ({
  load: async () => loadLocal(team),
  save: async (patches) => {
    const next = applyPatches(loadLocal(team), patches)
    saveRows(team, next.rows)
    saveAllocations(team, next.allocations)
    saveColours(next.colours)
    if (next.milestonePlan !== undefined) saveMilestonePlan(team, next.milestonePlan)
    return next
  },
})

// Inside Azure DevOps: one document per team, shared with everyone (D100). It goes by
// the team's id, which a rename keeps. A team without one gets what this browser had
// from before plans were shared.
export function sharedPlanStore(documents: HostDocuments, teamId: () => Promise<string>, team: string): PlanStore {
  return {
    async load() {
      const id = await teamId()
      const stored = await documents.get(planCollection, id)
      if (stored) return parseStored(stored)
      const local = loadLocal(team)
      if (!isEmptyPlan(local)) await documents.create(planCollection, { id, ...toStored(local) })
      return local
    },

    // Changes the document as it is now, not as it was loaded, so teammates' changes
    // stay. Azure DevOps refuses the write if someone saves between the two calls.
    async save(patches) {
      const id = await teamId()
      const stored = await documents.get(planCollection, id)
      const next = applyPatches(stored ? parseStored(stored) : emptyPlan, patches)
      if (stored) await documents.set(planCollection, { id, ...toStored(next), __etag: stored.__etag })
      else await documents.create(planCollection, { id, ...toStored(next) })
      return next
    },
  }
}
