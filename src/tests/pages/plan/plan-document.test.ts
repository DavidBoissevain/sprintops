import { describe, expect, it } from 'vitest'
import { applyPatches, diffPlan, emptyPlan, isEmptyPlan, parseStored, toStored, type PlanDocument } from '../../../pages/plan/plan-document.ts'

const plan: PlanDocument = {
  rows: { 1: 0, 2: 1 },
  allocations: { 1: { '2027-01-04': 50 } },
  colours: { 1: 'blue' },
  milestonePlan: 'plan-1',
}

describe('diffPlan and applyPatches', () => {
  it('hold only what changed, removals included', () => {
    const after: PlanDocument = { ...plan, rows: { 1: 0, 3: 2 }, allocations: { 1: { '2027-01-04': 60 } } }
    const patch = diffPlan(plan, after)
    expect(patch).toEqual({ rows: { 2: undefined, 3: 2 }, allocations: { 1: { '2027-01-04': 60 } }, colours: {} })
    expect(applyPatches(plan, [patch])).toEqual(after)
  })

  it('are empty when nothing changed', () => {
    expect(isEmptyPlan(diffPlan(plan, structuredClone(plan)))).toBe(true)
  })

  it("leave a teammate's changes to other items", () => {
    const mine = diffPlan(plan, { ...plan, rows: { ...plan.rows, 1: 5 } })
    const theirs: PlanDocument = { ...plan, rows: { 1: 0, 2: 7 }, colours: { 1: 'red' } }
    expect(applyPatches(theirs, [mine])).toEqual({ ...theirs, rows: { 1: 5, 2: 7 } })
  })

  it('keep "none" apart from no change to the milestone plan', () => {
    const none = diffPlan(plan, { ...plan, milestonePlan: null })
    expect(isEmptyPlan(none)).toBe(false)
    expect(applyPatches(plan, [none]).milestonePlan).toBeNull()
    expect(applyPatches(plan, [diffPlan(plan, { ...plan, rows: {} })]).milestonePlan).toBe('plan-1')
  })
})

describe('the stored plan', () => {
  // The extension SDK drops null.
  it.each([['plan-1'], [null], [undefined]])('gives back milestone plan %j without storing null', (milestonePlan) => {
    const stored = toStored({ ...plan, milestonePlan })
    expect(Object.values(stored)).not.toContain(null)
    expect(parseStored(JSON.parse(JSON.stringify(stored)))).toEqual({ ...plan, milestonePlan })
  })

  it('skips what it does not understand', () => {
    expect(parseStored({ id: 'a', rows: { 1: 'top', 2: 1 }, allocations: 'none', colours: { 1: 'magenta', 2: 'red' }, milestonePlan: 4 })).toEqual({
      ...emptyPlan,
      rows: { 2: 1 },
      colours: { 2: 'red' },
      milestonePlan: undefined,
    })
  })
})
