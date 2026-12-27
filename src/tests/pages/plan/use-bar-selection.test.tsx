// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Grid } from '../../../pages/plan/plan-layout.ts'
import { useBarSelection } from '../../../pages/plan/use-bar-selection.ts'
import { usePointerDrag } from '../../../pages/plan/use-pointer-drag.ts'

// Two ten-day sprints of 200 px, with a bar in each in the first row and one below.
const grid: Grid = {
  sprints: [
    { key: 'a', name: 'Sprint 1', start: 0, end: 9 },
    { key: 'b', name: 'Sprint 2', start: 10, end: 19 },
  ],
  columnWidth: 200,
}
const allBars = [
  { id: 1, span: { from: 0, to: 10 }, row: 0 },
  { id: 2, span: { from: 10, to: 20 }, row: 0 },
  { id: 3, span: { from: 0, to: 10 }, row: 1 },
]

let container: HTMLElement
let root: Root

function Harness({ bars }: { bars: typeof allBars }) {
  const scroller = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const { selected, box, startBox } = useBarSelection({ grid, bars, scroller, body, startDrag: usePointerDrag() })
  return (
    <>
      <div ref={scroller}>
        <div ref={body} data-body onPointerDown={startBox}>
          <div role="button" />
        </div>
      </div>
      <output>{[...selected].join()}</output>
      {box && <i>{Object.values(box).join()}</i>}
    </>
  )
}

const show = (bars = allBars) => act(() => root.render(<Harness bars={bars} />))
const body = () => container.querySelector('[data-body]')!
const selected = () => container.querySelector('output')?.textContent
const drawn = () => container.querySelector('i')
const fire = (target: EventTarget, type: string, x = 0, y = 0) =>
  act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y })))

function draw(from: [number, number], to: [number, number]) {
  fire(body(), 'pointerdown', ...from)
  fire(window, 'pointermove', ...to)
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no layout.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300))
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  show()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useBarSelection', () => {
  it('selects the bars the box touches while it is drawn, in place of the earlier ones', () => {
    draw([150, 200], [250, 30])
    expect(selected()).toBe('1,2,3')
    fire(window, 'pointermove', 100, 100)
    expect(selected()).toBe('3')
    fire(window, 'pointerup')
    expect(drawn()).toBeNull()
    expect(selected()).toBe('3')

    draw([390, 200], [300, 30])
    fire(window, 'pointerup')
    expect(selected()).toBe('2')
  })

  it('keeps the box inside the plan', () => {
    draw([150, 200], [900, 900])
    expect(drawn()?.textContent).toBe('150,400,200,300')
    fire(window, 'pointerup')
  })

  it('clears the selection with a click on the empty plan', () => {
    draw([150, 200], [250, 30])
    fire(window, 'pointerup')
    fire(body(), 'pointerdown', 150, 200)
    fire(window, 'pointerup', 150, 200)
    expect(selected()).toBe('')
  })

  it('puts the earlier selection back on Escape', () => {
    draw([390, 200], [300, 30])
    fire(window, 'pointerup')
    draw([150, 200], [100, 100])
    expect(selected()).toBe('3')
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(selected()).toBe('2')
    expect(drawn()).toBeNull()
  })

  it('does not start on a bar, and forgets bars that left the plan', () => {
    fire(container.querySelector('[role="button"]')!, 'pointerdown', 150, 200)
    fire(window, 'pointermove', 250, 30)
    expect(drawn()).toBeNull()

    draw([150, 200], [250, 30])
    fire(window, 'pointerup')
    show(allBars.slice(1))
    expect(selected()).toBe('2,3')
  })
})
