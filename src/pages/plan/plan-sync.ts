import type { QueryClient } from '@tanstack/react-query'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { applyPatches, diffPlan, isEmptyPlan, type PlanDocument, type PlanPatch } from './plan-document.ts'
import type { PlanStore } from './plan-store.ts'

interface TeamPlan {
  key: readonly unknown[]
  store: PlanStore
  // Changes on screen that aren't saved yet, those being saved included.
  pending: PlanPatch[]
  saving: boolean
  // How many saves have ended, saved or not.
  saves: number
}

// Keeps each team's plan in the query cache and saves changes to it. A change shows at
// once. Saves of a team run one at a time and take every change made so far, so the rows
// and shares of one drop go together. A save isn't retried (D35): a failure shows a toast
// and reloads the plan.
export function createPlanSync(queryClient: QueryClient) {
  const teams = new Map<string, TeamPlan>()

  // The query's function. A reload keeps the changes that aren't saved yet.
  async function load(team: string, key: readonly unknown[], store: PlanStore): Promise<PlanDocument> {
    const current = teams.get(team) ?? { key, store, pending: [], saving: false, saves: 0 }
    teams.set(team, current)
    for (;;) {
      const { saves } = current
      const plan = await store.load()
      // What was read may be from before a save that ended meanwhile.
      if (saves === current.saves) return applyPatches(plan, current.pending)
    }
  }

  async function flush(current: TeamPlan) {
    if (current.saving) return
    current.saving = true
    // Waits for the other changes of the same event.
    await Promise.resolve()
    while (current.pending.length > 0) {
      const sent = [...current.pending]
      try {
        const saved = await current.store.save(sent)
        current.pending.splice(0, sent.length)
        queryClient.setQueryData<PlanDocument>(current.key, applyPatches(saved, current.pending))
      } catch (error) {
        current.pending = []
        toasts.add({ title: 'Could not save the plan layout', description: `${reasonOf(error)} Reloading to show what was saved.` })
        void queryClient.invalidateQueries({ queryKey: current.key })
      }
      current.saves += 1
    }
    current.saving = false
  }

  // Works from the cache, not from a render, as changes can follow each other before the
  // next one. The team can be another than the one shown, for an undo.
  function update(team: string, change: (plan: PlanDocument) => PlanDocument) {
    const current = teams.get(team)
    const plan = current && queryClient.getQueryData<PlanDocument>(current.key)
    if (!plan) return
    const next = change(plan)
    const patch = diffPlan(plan, next)
    if (isEmptyPlan(patch)) return
    queryClient.setQueryData<PlanDocument>(current.key, next)
    current.pending.push(patch)
    void flush(current)
  }

  return { load, update }
}
