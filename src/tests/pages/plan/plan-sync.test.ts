import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../../lib/toasts.ts'
import { applyPatches, emptyPlan, type PlanDocument, type PlanPatch } from '../../../pages/plan/plan-document.ts'
import { createPlanSync } from '../../../pages/plan/plan-sync.ts'

const team = 'Fabrikam/Web'
const key = ['plan-layout', 'Fabrikam', 'Web']

const settle = () => new Promise((resolve) => setTimeout(resolve))

// A plan in Azure DevOps whose saves wait until the test lets them through.
async function open() {
  const queryClient = new QueryClient()
  const sync = createPlanSync(queryClient)
  const server = { plan: { ...emptyPlan, rows: { 1: 0, 2: 1 } } as PlanDocument }
  const waiting: { land: () => void; fail: () => void }[] = []
  const store = {
    load: vi.fn(async () => server.plan),
    save: vi.fn(
      (patches: PlanPatch[]) =>
        new Promise<PlanDocument>((resolve, reject) => {
          waiting.push({ land: () => resolve((server.plan = applyPatches(server.plan, patches))), fail: () => reject(new Error('Changed')) })
        }),
    ),
  }
  const reload = () => queryClient.fetchQuery({ queryKey: key, queryFn: () => sync.load(team, key, store), retry: false })
  await reload()
  const setRow = (id: number, row: number) => sync.update(team, (plan) => ({ ...plan, rows: { ...plan.rows, [id]: row } }))
  return { queryClient, sync, server, store, waiting, reload, setRow, shown: () => queryClient.getQueryData<PlanDocument>(key) }
}

afterEach(() => vi.restoreAllMocks())

describe('createPlanSync', () => {
  it('shows changes at once and saves those of one drop together', async () => {
    const { sync, store, setRow, shown } = await open()
    setRow(1, 4)
    sync.update(team, (plan) => ({ ...plan, allocations: { 1: { '2027-01-04': 50 } } }))
    expect(shown()).toMatchObject({ rows: { 1: 4, 2: 1 }, allocations: { 1: { '2027-01-04': 50 } } })
    await settle()
    expect(store.save).toHaveBeenCalledOnce()
    expect(store.save.mock.calls[0][0]).toHaveLength(2)
  })

  it('saves nothing when nothing changed, or before the plan is loaded', async () => {
    const { sync, store, setRow } = await open()
    setRow(1, 0)
    sync.update('Fabrikam/Data', () => ({ ...emptyPlan, rows: { 1: 1 } }))
    await settle()
    expect(store.save).not.toHaveBeenCalled()
  })

  it("saves later changes after the first save, and takes in a teammate's", async () => {
    const { server, store, waiting, setRow, shown } = await open()
    setRow(1, 4)
    await settle()
    setRow(1, 5)
    setRow(3, 6)
    await settle()
    expect(store.save).toHaveBeenCalledOnce()
    server.plan = { ...server.plan, rows: { ...server.plan.rows, 2: 9 } }
    waiting[0].land()
    await settle()
    expect(shown()?.rows).toEqual({ 1: 5, 2: 9, 3: 6 })
    expect(store.save).toHaveBeenCalledTimes(2)
    waiting[1].land()
    await settle()
    expect(server.plan.rows).toEqual({ 1: 5, 2: 9, 3: 6 })
  })

  it('keeps unsaved changes over a reload', async () => {
    const { waiting, reload, setRow, shown } = await open()
    setRow(1, 4)
    await settle()
    await reload()
    expect(shown()?.rows).toEqual({ 1: 4, 2: 1 })
    waiting[0].land()
    await settle()
    expect(shown()?.rows).toEqual({ 1: 4, 2: 1 })
  })

  it('reads again when a save ended during a reload', async () => {
    const { server, store, waiting, reload, setRow, shown } = await open()
    setRow(1, 4)
    await settle()
    const old = server.plan
    let answer: (plan: PlanDocument) => void = () => {}
    store.load.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const reloading = reload()
    await settle()
    waiting[0].land()
    await settle()
    answer(old)
    await reloading
    expect(shown()?.rows).toEqual({ 1: 4, 2: 1 })
  })

  it('does not retry a failed save, but says so and reloads', async () => {
    const add = vi.spyOn(toasts, 'add')
    const { queryClient, store, waiting, reload, setRow, shown } = await open()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    setRow(1, 4)
    await settle()
    waiting[0].fail()
    await settle()
    expect(store.save).toHaveBeenCalledOnce()
    expect(add).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Could not save the plan layout' }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
    await reload()
    expect(shown()?.rows).toEqual({ 1: 0, 2: 1 })
    // The next change saves again.
    setRow(2, 3)
    await settle()
    expect(store.save).toHaveBeenCalledTimes(2)
  })
})
