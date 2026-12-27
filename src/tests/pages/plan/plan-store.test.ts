// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostDocument } from '../../../lib/extension-data.ts'
import { diffPlan, emptyPlan, type PlanDocument } from '../../../pages/plan/plan-document.ts'
import { loadColours, loadMilestonePlan, loadRows, saveColours, saveMilestonePlan, saveRows } from '../../../pages/plan/plan-storage.ts'
import { localPlanStore, sharedPlanStore } from '../../../pages/plan/plan-store.ts'

const team = 'Fabrikam/Web'
const id = 'team-guid'

// Azure DevOps' storage: every write raises the version, and one for an older version is refused.
let stored: HostDocument | undefined
const documents = {
  get: vi.fn(async () => stored && structuredClone(stored)),
  create: vi.fn(async (_collection: string, document: HostDocument) => {
    if (stored) throw new Error('Exists')
    return (stored = { ...document, __etag: 1 })
  }),
  set: vi.fn(async (_collection: string, document: HostDocument) => {
    if (document.__etag !== stored?.__etag) throw new Error('Changed')
    return (stored = { ...document, __etag: (document.__etag ?? 0) + 1 })
  }),
}
const shared = () => sharedPlanStore(documents, async () => id, team)
const change = (after: Partial<PlanDocument>) => [diffPlan(emptyPlan, { ...emptyPlan, ...after })]

beforeEach(() => {
  stored = undefined
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => localStorage.clear())

describe('sharedPlanStore', () => {
  it("fills a team's first shared plan with what this browser had", async () => {
    saveRows(team, { 1: 3 })
    saveRows('Fabrikam/Data', { 9: 1 })
    saveColours({ 1: 'red' })
    saveMilestonePlan(team, null)
    const plan = { rows: { 1: 3 }, allocations: {}, colours: { 1: 'red' }, milestonePlan: null }
    expect(await shared().load()).toEqual(plan)
    expect(stored).toMatchObject({ id, rows: { 1: 3 }, colours: { 1: 'red' } })
    expect(await shared().load()).toEqual(plan)
    expect(documents.create).toHaveBeenCalledOnce()
  })

  it('writes nothing on opening when this browser has nothing', async () => {
    expect(await shared().load()).toEqual(emptyPlan)
    expect(documents.create).not.toHaveBeenCalled()
  })

  it('leaves the shared plan alone when this browser has other data', async () => {
    stored = { id, rows: { 1: 0 }, __etag: 4 }
    saveRows(team, { 1: 3 })
    expect((await shared().load()).rows).toEqual({ 1: 0 })
    expect(stored.__etag).toBe(4)
  })

  it('writes nothing when the plan could not be read', async () => {
    saveRows(team, { 1: 3 })
    documents.get.mockRejectedValueOnce(new Error('Offline'))
    await expect(shared().load()).rejects.toThrow('Offline')
    documents.get.mockRejectedValueOnce(new Error('Offline'))
    await expect(shared().save(change({ rows: { 1: 1 } }))).rejects.toThrow('Offline')
    expect(documents.create).not.toHaveBeenCalled()
    expect(documents.set).not.toHaveBeenCalled()
  })

  it("keeps teammates' changes, and names the version it read", async () => {
    stored = { id, rows: { 1: 0, 2: 7 }, colours: { 2: 'red' }, __etag: 4 }
    const saved = await shared().save(change({ rows: { 1: 5 } }))
    expect(saved).toMatchObject({ rows: { 1: 5, 2: 7 }, colours: { 2: 'red' } })
    expect(documents.set).toHaveBeenCalledExactlyOnceWith('plans', expect.objectContaining({ id, rows: { 1: 5, 2: 7 }, __etag: 4 }))
  })

  it('makes the document on the first change', async () => {
    await shared().save(change({ colours: { 1: 'blue' } }))
    expect(stored).toMatchObject({ id, colours: { 1: 'blue' } })
  })

  it('leaves this browser alone', async () => {
    await shared().save(change({ rows: { 1: 5 } }))
    expect(loadRows(team)).toEqual({})
  })
})

describe('localPlanStore', () => {
  it('keeps the plan in this browser, with colours for all teams', async () => {
    saveColours({ 9: 'teal' })
    await localPlanStore(team).save(change({ rows: { 1: 5 }, colours: { 1: 'blue' }, milestonePlan: 'plan-1' }))
    expect(loadRows(team)).toEqual({ 1: 5 })
    expect(loadColours()).toEqual({ 1: 'blue', 9: 'teal' })
    expect(loadMilestonePlan(team)).toBe('plan-1')
    expect((await localPlanStore(team).load()).rows).toEqual({ 1: 5 })
  })
})
