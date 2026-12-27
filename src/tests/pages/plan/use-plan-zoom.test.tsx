// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { columnWidthAt, zoomLevels } from '../../../pages/plan/plan-zoom.ts'
import { usePlanZoom } from '../../../pages/plan/use-plan-zoom.ts'

let container: HTMLElement
let root: Root

function Harness({ start, dragging }: { start: number; dragging: boolean }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState(start)
  const step = usePlanZoom({ scroller, shown: true, zoom: value, onZoom: setValue, dragging })
  return (
    <>
      <div ref={scroller} />
      <output>{value}</output>
      <button onClick={() => step('in')}>in</button>
      <button onClick={() => step('out')}>out</button>
    </>
  )
}

const show = ({ start = 1, dragging = false } = {}) => act(() => root.render(<Harness start={start} dragging={dragging} />))
const scroller = () => container.firstElementChild as HTMLDivElement
const zoom = () => Number(container.querySelector('output')?.textContent)
const step = (direction: 'in' | 'out') => act(() => container.querySelectorAll('button')[direction === 'in' ? 0 : 1].click())

function wheel(options: WheelEventInit) {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, ...options })
  act(() => void scroller().dispatchEvent(event))
  return event
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no scrolling.
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === 'object') this.scrollLeft = options.left ?? 0
  }
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('usePlanZoom', () => {
  it('zooms with Ctrl+scroll instead of the browser, around the pointer', () => {
    show()
    scroller().scrollLeft = 300
    expect(wheel({ ctrlKey: true, clientX: 200 }).defaultPrevented).toBe(true)
    expect(zoom()).toBeGreaterThan(1)
    // The point under the pointer is still under it.
    expect((scroller().scrollLeft + 200) / columnWidthAt(zoom())).toBeCloseTo(500 / columnWidthAt(1))
  })

  it('keeps zooming from where the last scroll left it', () => {
    show()
    wheel({ ctrlKey: true })
    const once = zoom()
    wheel({ ctrlKey: true })
    expect(zoom()).toBeGreaterThan(once)
  })

  it('leaves plain scrolling alone', () => {
    show()
    expect(wheel({}).defaultPrevented).toBe(false)
    expect(zoom()).toBe(1)
  })

  it('does not zoom the plan or the page during a drag, with a button down, or at the limit', () => {
    show({ dragging: true })
    expect(wheel({ ctrlKey: true }).defaultPrevented).toBe(true)
    step('in')
    expect(zoom()).toBe(1)

    show()
    expect(wheel({ ctrlKey: true, buttons: 1 }).defaultPrevented).toBe(true)
    expect(zoom()).toBe(1)

    act(() => root.render(null))
    show({ start: zoomLevels[0] })
    expect(wheel({ ctrlKey: true, deltaY: 100 }).defaultPrevented).toBe(true)
    expect(zoom()).toBe(zoomLevels[0])
  })

  it('steps through the levels with the buttons', () => {
    show()
    step('in')
    expect(zoom()).toBe(1.25)
    step('out')
    expect(zoom()).toBe(1)
  })
})
