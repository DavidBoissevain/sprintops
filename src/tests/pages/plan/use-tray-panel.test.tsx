// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '../../../components/ui/resizable.tsx'
import { useTrayPanel } from '../../../pages/plan/use-tray-panel.ts'

const groupHeight = 1000
const savedKey = 'react-resizable-panels:sprintops.plan-tray:plan:tray'

let container: HTMLElement
let root: Root
let tray: ReturnType<typeof useTrayPanel>

function Harness() {
  const panel = useTrayPanel()
  useEffect(() => {
    tray = panel
  })
  return (
    <ResizablePanelGroup orientation="vertical" {...panel.groupProps}>
      <ResizablePanel id="plan" minSize={120} />
      <ResizableHandle />
      <ResizablePanel id="tray" groupResizeBehavior="preserve-pixel-size" {...panel.panelProps} />
    </ResizablePanelGroup>
  )
}

// The tray's share of the group, which is 1000 px high.
const height = () => Math.round(Number(container.querySelector<HTMLElement>('#tray')?.style.flexGrow) * groupHeight)
const toggle = () => act(() => tray.toggle())

function open() {
  root = createRoot(container)
  act(() => root.render(<Harness />))
}

function reopen() {
  act(() => root.unmount())
  open()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  // jsdom has no layout: only the panels have a height, together that of the group.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-panel') ? groupHeight / 2 : this.hasAttribute('data-group') ? groupHeight : 0
  })
  container = document.body.appendChild(document.createElement('div'))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useTrayPanel', () => {
  it('collapses to a bar and opens to the height from before', () => {
    open()
    expect([tray.collapsed, height()]).toEqual([false, 260])
    toggle()
    expect([tray.collapsed, height()]).toEqual([true, 36])
    toggle()
    expect([tray.collapsed, height()]).toEqual([false, 260])
  })

  it('stays collapsed on the next visit, and then opens to the dragged height', () => {
    localStorage.setItem(savedKey, JSON.stringify({ plan: 60, tray: 40 }))
    open()
    expect(height()).toBe(400)
    toggle()
    reopen()
    expect([tray.collapsed, height()]).toEqual([true, 36])
    expect(tray.sliding).toBe(false)
    toggle()
    expect([tray.collapsed, height()]).toEqual([false, 400])
  })

  it('opens at its lowest height when the saved one is too low for this window', () => {
    localStorage.setItem(savedKey, JSON.stringify({ plan: 95, tray: 5 }))
    localStorage.setItem('sprintops.plan-tray-collapsed', 'true')
    open()
    toggle()
    expect([tray.collapsed, height()]).toEqual([false, 144])
  })
})
