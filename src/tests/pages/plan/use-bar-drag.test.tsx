// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, useEffect, useRef, type PointerEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startDateField, targetDateField } from '../../../pages/backlog/backlog-api.ts'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import type { UndoEntry } from '../../../pages/backlog/undo/undo.ts'
import { isoOf } from '../../../lib/sprint-dates.ts'
import type { Grid } from '../../../pages/plan/plan-layout.ts'
import { useBarDrag, type PlacedItem } from '../../../pages/plan/use-bar-drag.ts'
import { usePointerDrag } from '../../../pages/plan/use-pointer-drag.ts'

// Four ten-day sprints of 200 px.
const grid: Grid = {
  sprints: [0, 1, 2, 3].map((index) => ({ key: `s${index}`, name: `Sprint ${index + 1}`, start: index * 10, end: index * 10 + 9 })),
  columnWidth: 200,
}

const item = (id: number, sprint: number): PlacedItem => {
  const span = { from: sprint * 10, to: sprint * 10 + 10 }
  const node: BacklogNode = {
    id,
    title: `Feature ${id}`,
    type: 'Feature',
    state: 'New',
    fields: { [startDateField]: isoOf(span.from), [targetDateField]: isoOf(span.to - 1) },
    children: [],
  }
  return { node, span }
}
const placed = [item(1, 0), item(2, 1), item(3, 1)]
const layout = new Map([
  [1, 0],
  [2, 1],
  [3, 2],
])

const updateWorkItem = vi.fn(async (_id: number, _operations: unknown[]) => undefined)
const changeRows = vi.fn()
const changeAllocations = vi.fn()
const clearSelection = vi.fn()
const push = vi.fn((_entry: UndoEntry) => 1)
const kept = {
  team: 'Fabrikam/Web',
  // 9 is a finished bar in an earlier sprint, which isn't loaded.
  rows: { 1: 0, 2: 1, 3: 2, 9: 4 },
  allocations: { 1: { s0: 10 }, 2: { s1: 20 }, 3: { s1: 30 } },
  changeRows,
  changeAllocations,
}

let container: HTMLElement
let root: Root
let drag: ReturnType<typeof useBarDrag>

function Harness({ selected }: { selected: number[] }) {
  const scroller = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLDivElement>(null)
  const current = useBarDrag({
    client: { updateWorkItem, teamKey: ['Fabrikam', 'Web'] } as never,
    grid,
    sprints: grid.sprints,
    spans: new Map(),
    width: 800,
    snap: 'sprint',
    kept,
    undo: { push },
    placed,
    layout,
    selected: new Set(selected),
    clearSelection,
    scroller,
    body,
    tray,
    startDrag: usePointerDrag(),
    onOpen: () => {},
  })
  useEffect(() => {
    drag = current
  })
  return (
    <>
      <div ref={scroller} data-top={0}>
        <div ref={body} data-top={0} />
      </div>
      <div ref={tray} data-top={500} />
    </>
  )
}

const show = (selected: number[]) =>
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Harness selected={selected} />
      </QueryClientProvider>,
    ),
  )

const fire = (type: string, x: number, y: number) => act(async () => void window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y })))

// Presses the bar at 300, 200 and moves it, without letting go.
async function lift(id: number, dx: number, dy: number, mode: 'move' | 'to' = 'move') {
  const press = { button: 0, clientX: 300, clientY: 200, preventDefault: () => {} } as PointerEvent
  act(() => drag.dragBar(press, placed.find(({ node }) => node.id === id)!, mode))
  await fire('pointermove', 300 + dx, 200 + dy)
}
const drop = (dx: number, dy: number) => fire('pointerup', 300 + dx, 200 + dy)

// The one entry on the undo stack.
function pushed() {
  expect(push).toHaveBeenCalledOnce()
  const [entry] = push.mock.calls[0]
  if (entry.kind !== 'plan') throw new Error(`Unexpected ${entry.kind}`)
  return entry
}

const written = () => updateWorkItem.mock.calls.map(([id]) => id)

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no layout: the plan is 500 px high, with the tray below it.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return new DOMRect(0, Number((this as HTMLElement).dataset.top), 800, 500)
  })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('useBarDrag', () => {
  it('moves the selection together, saving all rows and shares at once, and keeps the rows of bars that are not loaded', async () => {
    show([1, 2])
    await lift(1, 200, 0)
    expect(drag.preview?.landings.map(({ node, span, row }) => [node.id, span.from, row])).toEqual([
      [1, 10, 0],
      [2, 20, 1],
    ])
    await drop(200, 0)
    expect(written()).toEqual([1, 2])
    expect(changeRows).toHaveBeenCalledExactlyOnceWith({ 1: 0, 2: 1, 3: 2, 9: 4 })
    expect(changeAllocations).toHaveBeenCalledExactlyOnceWith({ 1: { s1: 10 }, 2: { s2: 20 }, 3: { s1: 30 } })
    expect(clearSelection).not.toHaveBeenCalled()
  })

  it('writes no dates when the selection only changes rows, and keeps its shape at the top', async () => {
    show([2, 3])
    await lift(3, 0, -190)
    expect(drag.preview?.landings.map(({ row }) => row)).toEqual([0, 1])
    await drop(0, -190)
    expect(written()).toEqual([])
    // Feature 1 is in another sprint, so nothing pushes it.
    expect(changeRows).toHaveBeenCalledExactlyOnceWith({ 1: 0, 2: 0, 3: 1, 9: 4 })
  })

  it('takes the whole selection off the plan on the tray', async () => {
    show([1, 3])
    await lift(1, 0, 400)
    expect(drag.preview?.overTray).toBe(true)
    await drop(0, 400)
    expect(written()).toEqual([1, 3])
    expect(updateWorkItem.mock.calls[0][1]).toContainEqual({ op: 'remove', path: `/fields/${startDateField}` })
    expect(changeRows).toHaveBeenCalledExactlyOnceWith({ 2: 1, 9: 4 })
    expect(changeAllocations).toHaveBeenCalledExactlyOnceWith({ 2: { s1: 20 } })
    expect(clearSelection).toHaveBeenCalled()
  })

  it('moves a bar outside the selection alone and clears the selection', async () => {
    show([1, 2])
    await lift(3, 200, 0)
    await drop(200, 0)
    expect(clearSelection).toHaveBeenCalledOnce()
    expect(written()).toEqual([3])
  })

  it('resizes only the bar whose edge is dragged', async () => {
    show([1, 2])
    await lift(1, 200, 0, 'to')
    await drop(200, 0)
    expect(written()).toEqual([1])
    expect(clearSelection).not.toHaveBeenCalled()
  })

  it('puts one drop on the undo stack, with the rows, shares and dates it had', async () => {
    show([1, 2])
    await lift(1, 200, 0)
    await drop(200, 0)
    const { layout: before, saved } = pushed()
    expect(before).toEqual({ team: 'Fabrikam/Web', rows: kept.rows, allocations: { 1: { s0: 10 }, 2: { s1: 20 } } })
    expect((await saved).map(({ node, edits }) => [node.id, edits])).toEqual([
      [1, [{ field: startDateField, value: isoOf(0) }, { field: targetDateField, value: isoOf(9) }]],
      [2, [{ field: startDateField, value: isoOf(10) }, { field: targetDateField, value: isoOf(19) }]],
    ])
  })

  it('undoes only the items that saved', async () => {
    updateWorkItem.mockRejectedValueOnce(new Error('Refused'))
    show([1, 2])
    await lift(1, 200, 0)
    await drop(200, 0)
    expect((await pushed().saved).map(({ node }) => node.id)).toEqual([2])
  })

  it('undoes a drop that only changed rows without a write', async () => {
    show([2, 3])
    await lift(3, 0, -190)
    await drop(0, -190)
    const { layout: before, saved } = pushed()
    expect(before).toEqual({ team: 'Fabrikam/Web', rows: kept.rows, allocations: {} })
    expect(await saved).toEqual([])
  })

  it('undoes taking the selection off the plan in one go', async () => {
    show([1, 3])
    await lift(1, 0, 400)
    await drop(0, 400)
    const { layout: before, saved } = pushed()
    expect(before.allocations).toEqual({ 1: { s0: 10 }, 3: { s1: 30 } })
    expect((await saved).map(({ node }) => node.id)).toEqual([1, 3])
  })

  it('has nothing to undo when a bar lands where it was', async () => {
    show([])
    await lift(1, 20, 5)
    await drop(20, 5)
    expect(push).not.toHaveBeenCalled()
  })

  it('writes nothing after Escape', async () => {
    show([1, 2])
    await lift(1, 200, 0)
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    await drop(200, 0)
    expect(drag.preview).toBeUndefined()
    expect(written()).toEqual([])
    expect(changeRows).not.toHaveBeenCalled()
  })
})
