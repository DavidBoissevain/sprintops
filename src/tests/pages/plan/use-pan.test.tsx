// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePan } from '../../../pages/plan/use-pan.ts'
import { usePointerDrag } from '../../../pages/plan/use-pointer-drag.ts'

let container: HTMLElement
let root: Root
const barPress = vi.fn()

function Harness() {
  const scroller = useRef<HTMLDivElement>(null)
  const { panning, pan } = usePan(scroller, usePointerDrag())
  return (
    <>
      <div ref={scroller} onPointerDownCapture={pan}>
        <span
          onPointerDown={(event) => {
            event.stopPropagation()
            barPress()
          }}
        >
          Title
        </span>
      </div>
      <output>{String(panning)}</output>
    </>
  )
}

const scroller = () => container.firstElementChild as HTMLDivElement
const panning = () => container.querySelector('output')?.textContent

function fire(target: EventTarget, type: string, options: MouseEventInit) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...options })
  act(() => void target.dispatchEvent(event))
  return event
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() => root.render(<Harness />))
  scroller().scrollLeft = 300
  scroller().scrollTop = 100
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('usePan', () => {
  it.each(['the empty plan', "a bar's title"])('pans with the wheel button from %s', (from) => {
    const target = from === 'the empty plan' ? scroller() : container.querySelector('span')!
    const press = fire(target, 'pointerdown', { button: 1, clientX: 200, clientY: 200 })
    // Or the browser starts its own wheel-button scrolling.
    expect(press.defaultPrevented).toBe(true)
    expect(panning()).toBe('true')
    fire(window, 'pointermove', { clientX: 150, clientY: 220 })
    expect([scroller().scrollLeft, scroller().scrollTop]).toEqual([350, 80])
    fire(window, 'pointerup', { button: 1 })
    expect(panning()).toBe('false')
    expect(barPress).not.toHaveBeenCalled()
  })

  it('leaves the left button to the bars and the selection', () => {
    fire(container.querySelector('span')!, 'pointerdown', { button: 0, clientX: 200, clientY: 200 })
    fire(window, 'pointermove', { clientX: 150, clientY: 220 })
    expect(scroller().scrollLeft).toBe(300)
    expect(barPress).toHaveBeenCalledOnce()
  })
})
