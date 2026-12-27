// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import type { TrayGroup } from '../../../pages/plan/plan-tray.ts'
import { PlanTray } from '../../../pages/plan/PlanTray.tsx'

const node = (id: number, type: string, title: string): BacklogNode => ({ id, title, type, state: 'New', fields: {}, children: [] })

const portal = node(1, 'Epic', 'Customer portal')
const scanning = node(2, 'Epic', 'Warehouse scanning')
const groups: TrayGroup[] = [
  { epic: portal, open: [node(10, 'Feature', 'Address book')], plannedCount: 1 },
  { epic: scanning, open: [], plannedCount: 0 },
  { open: [node(30, 'Feature', 'Mail server')], plannedCount: 0 },
]

let container: HTMLElement
let root: Root
const onNew = vi.fn()
const onToggle = vi.fn()
const scrollIntoView = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = scrollIntoView
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function show(props: Partial<ComponentProps<typeof PlanTray>> = {}) {
  act(() =>
    root.render(
      <PlanTray
        ref={null}
        collapsed={false}
        onToggle={onToggle}
        groups={groups}
        spanOf={() => undefined}
        topType="Epic"
        newTopType="Epic"
        newChildType="Feature"
        onNew={onNew}
        colourOf={() => 'purple'}
        look="subtle"
        onColour={() => {}}
        over={false}
        onDragStart={() => {}}
        onOpen={() => {}}
        {...props}
      />,
    ),
  )
}

const button = (name: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)
const click = (element: HTMLElement | null | undefined) => act(() => element?.click())
const rows = () => [...container.querySelectorAll<HTMLElement>('[role="option"]')]
const picked = () => container.querySelector('[role="option"][aria-selected="true"]')?.textContent
const search = () => container.querySelector('input') as HTMLInputElement

function find(text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search(), text)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('PlanTray [+]', () => {
  it('makes an Epic without a parent', () => {
    show()
    click(button('New Epic'))
    expect(onNew.mock.calls).toEqual([['Epic']])
  })

  it('makes a Feature under the picked Epic', () => {
    show()
    click(rows()[1])
    click(button('New Feature under Warehouse scanning'))
    expect(onNew.mock.calls).toEqual([['Feature', scanning]])
  })

  it('makes a Feature without a parent when No Epic is picked', () => {
    show()
    click(rows()[2])
    click(button('New Feature'))
    expect(onNew.mock.calls).toEqual([['Feature', undefined]])
  })

  it('is there for Epics on an empty backlog, but not for Features', () => {
    show({ groups: [] })
    expect(button('New Epic')).not.toBeNull()
    expect(button('New Feature')).toBeNull()
    expect(container.textContent).toContain('No Epics yet.')
  })

  it('stays when a search finds nothing', () => {
    show()
    find('nowhere')
    expect(container.textContent).toContain('Nothing matches.')
    expect(button('New Epic')).not.toBeNull()
  })

  it('is left out without a type to make', () => {
    show({ newTopType: undefined, newChildType: undefined })
    expect(button('New Epic')).toBeNull()
    expect(button('New Feature under Customer portal')).toBeNull()
  })
})

describe('PlanTray Epics on the plan', () => {
  it('shows where the picked Epic sits instead of a chip to drag', () => {
    show()
    expect(container.textContent).not.toContain('On the plan')
    // 4 to 24 January 2027.
    show({ spanOf: (item) => (item.id === portal.id ? { from: 20822, to: 20843 } : undefined) })
    expect(container.textContent).toContain('On the plan · 4 Jan – 24 Jan')
    expect(rows()[0].title).toBe('On the plan · 4 Jan – 24 Jan')
    expect(rows()[1].title).toBe('')
  })
})

describe('PlanTray collapsed', () => {
  it('keeps only the button to open it within reach', () => {
    show()
    expect(container.querySelector('[inert]')).toBeNull()
    click(button('Collapse tray'))
    expect(onToggle).toHaveBeenCalledOnce()
    show({ collapsed: true })
    const reachable = [...container.querySelectorAll('button, input')].filter((element) => !element.closest('[inert]'))
    expect(reachable).toEqual([button('Expand tray')])
  })

  it('still says what dropping a bar on it does', () => {
    show({ collapsed: true, over: true })
    expect(container.textContent).toContain('Drop to remove from the plan')
  })
})

describe('PlanTray chips', () => {
  it('show as much colour as the bars', () => {
    const chip = () => container.querySelector('button.touch-none')?.className
    show()
    expect(chip()).toContain('bg-card')
    show({ look: 'strong' })
    expect(chip()).toContain('bg-(--plan-solid)')
  })
})

describe('PlanTray after an item is made', () => {
  const made = node(3, 'Epic', 'Supplier onboarding')
  const reloaded = [...groups.slice(0, 2), { epic: made, open: [], plannedCount: 0 }, groups[2]]

  it('clears the search, and picks and scrolls to a new Epic once it is loaded', () => {
    show()
    find('address')
    show({ created: made })
    expect(search().value).toBe('')
    expect(scrollIntoView).not.toHaveBeenCalled()
    show({ created: made, groups: reloaded })
    expect(picked()).toBe('Supplier onboarding')
    expect(scrollIntoView).toHaveBeenCalledOnce()
  })

  it('keeps the picked Epic when a Feature is made', () => {
    show()
    click(rows()[1])
    show({ created: node(21, 'Feature', 'Offline mode') })
    expect(picked()).toBe('Warehouse scanning')
  })

  it('picks nothing for an item made before the page was opened', () => {
    show({ created: made, groups: reloaded })
    expect(picked()).toContain('Customer portal')
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
