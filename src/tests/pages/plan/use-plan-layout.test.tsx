// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAllocations, loadRows, saveAllocations, saveRows } from '../../../pages/plan/plan-storage.ts'
import { usePlanLayout } from '../../../pages/plan/use-plan-layout.ts'

const web = 'Fabrikam/Web'
const data = 'Fabrikam/Data'

let container: HTMLElement
let root: Root
let layout: ReturnType<typeof usePlanLayout>

function Harness({ team }: { team: string }) {
  const current = usePlanLayout(team)
  useEffect(() => {
    layout = current
  })
  return null
}
const show = (team: string) => act(() => root.render(<Harness team={team} />))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  saveRows(web, { 1: 3, 2: 4 })
  saveAllocations(web, { 1: { '2027-01-25': 10 }, 2: { '2027-01-25': 20 } })
  saveRows(data, { 9: 1 })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('usePlanLayout', () => {
  it('puts back all rows, and the shares of the bars in the drop only', () => {
    show(web)
    act(() => layout.restore({ team: web, rows: { 1: 0 }, allocations: { 1: undefined, 3: { '2027-01-04': 5 } } }))
    expect(layout.rows).toEqual({ 1: 0 })
    expect(layout.allocations).toEqual({ 2: { '2027-01-25': 20 }, 3: { '2027-01-04': 5 } })
    expect(loadRows(web)).toEqual(layout.rows)
    expect(loadAllocations(web)).toEqual(layout.allocations)
  })

  it('keeps both of two undos that follow each other before a render', () => {
    show(web)
    act(() => {
      layout.restore({ team: web, rows: { 1: 1 }, allocations: { 1: { '2027-01-04': 1 } } })
      layout.restore({ team: web, rows: { 1: 2 }, allocations: { 2: { '2027-01-04': 2 } } })
    })
    expect(layout.rows).toEqual({ 1: 2 })
    expect(layout.allocations).toEqual({ 1: { '2027-01-04': 1 }, 2: { '2027-01-04': 2 } })
    expect(loadAllocations(web)).toEqual(layout.allocations)
  })

  it("loads the new team's rows, which an undo for the old team leaves alone", () => {
    show(web)
    show(data)
    expect(layout.rows).toEqual({ 9: 1 })
    act(() => layout.restore({ team: web, rows: { 1: 0 }, allocations: {} }))
    expect(layout.rows).toEqual({ 9: 1 })
    expect(loadRows(data)).toEqual({ 9: 1 })
    expect(loadRows(web)).toEqual({ 1: 0 })
  })
})
