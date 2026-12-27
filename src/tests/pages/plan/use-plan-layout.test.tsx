// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAllocations, loadColours, loadMilestonePlan, loadRows, saveAllocations, saveRows } from '../../../pages/plan/plan-storage.ts'
import { usePlanLayout } from '../../../pages/plan/use-plan-layout.ts'

vi.mock('../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

const web = 'Fabrikam/Web'
const data = 'Fabrikam/Data'

let container: HTMLElement
let root: Root
let queryClient: QueryClient
let layout: ReturnType<typeof usePlanLayout>

function Harness({ team, enabled }: { team: string; enabled: boolean }) {
  const [project, name] = team.split('/')
  const current = usePlanLayout({ teamKey: [project, name], team: async () => ({ id: name, name }) }, enabled)
  useEffect(() => {
    layout = current
  })
  return null
}
// Lets the loads and saves end too, which start once `act` has rendered.
async function run(action: () => void) {
  act(action)
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)))
}
const show = (team: string, enabled = true) =>
  run(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Harness team={team} enabled={enabled} />
      </QueryClientProvider>,
    ),
  )

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  saveRows(web, { 1: 3, 2: 4 })
  saveAllocations(web, { 1: { '2027-01-25': 10 }, 2: { '2027-01-25': 20 } })
  saveRows(data, { 9: 1 })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  queryClient = new QueryClient()
})

afterEach(() => {
  act(() => root.unmount())
  queryClient.clear()
  container.remove()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('usePlanLayout', () => {
  it('puts back all rows, and the shares of the bars in the drop only', async () => {
    await show(web)
    await run(() => layout.restore({ team: web, rows: { 1: 0 }, allocations: { 1: undefined, 3: { '2027-01-04': 5 } } }))
    expect(layout.rows).toEqual({ 1: 0 })
    expect(layout.allocations).toEqual({ 2: { '2027-01-25': 20 }, 3: { '2027-01-04': 5 } })
    expect(loadRows(web)).toEqual(layout.rows)
    expect(loadAllocations(web)).toEqual(layout.allocations)
  })

  it('keeps both of two undos that follow each other before a render', async () => {
    await show(web)
    await run(() => {
      layout.restore({ team: web, rows: { 1: 1 }, allocations: { 1: { '2027-01-04': 1 } } })
      layout.restore({ team: web, rows: { 1: 2 }, allocations: { 2: { '2027-01-04': 2 } } })
    })
    expect(layout.rows).toEqual({ 1: 2 })
    expect(layout.allocations).toEqual({ 1: { '2027-01-04': 1 }, 2: { '2027-01-04': 2 } })
    expect(loadAllocations(web)).toEqual(layout.allocations)
  })

  it("loads the new team's rows, which an undo for the old team leaves alone", async () => {
    await show(web)
    await show(data)
    expect(layout.rows).toEqual({ 9: 1 })
    await run(() => layout.restore({ team: web, rows: { 1: 0 }, allocations: {} }))
    expect(layout.rows).toEqual({ 9: 1 })
    expect(loadRows(data)).toEqual({ 9: 1 })
    expect(loadRows(web)).toEqual({ 1: 0 })
  })

  it('loads only on the delivery plan, and still undoes on another page', async () => {
    await show(web, false)
    expect(layout.loaded).toBe(false)
    await show(web)
    expect(layout.loaded).toBe(true)
    await show(web, false)
    await run(() => layout.restore({ team: web, rows: { 1: 0 }, allocations: {} }))
    expect(loadRows(web)).toEqual({ 1: 0 })
  })

  it('changes a percentage, colours and the milestone plan', async () => {
    await show(web)
    await run(() => {
      layout.changePercent(1, '2027-02-08', 30)
      layout.changePercent(2, '2027-01-25', undefined)
      layout.changeColours([1, 2], 'teal')
      layout.chooseMilestonePlan(null)
    })
    expect(layout.allocations).toEqual({ 1: { '2027-01-25': 10, '2027-02-08': 30 }, 2: {} })
    expect(layout.colours).toEqual({ 1: 'teal', 2: 'teal' })
    expect(layout.milestonePlan).toBeNull()
    expect(loadColours()).toEqual(layout.colours)
    expect(loadMilestonePlan(web)).toBeNull()
  })
})
