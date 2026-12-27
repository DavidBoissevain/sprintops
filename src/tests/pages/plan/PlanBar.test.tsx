// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanBar } from '../../../pages/plan/PlanBar.tsx'

let container: HTMLElement
let root: Root
const onDragStart = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function show(props: Partial<ComponentProps<typeof PlanBar>> = {}) {
  act(() =>
    root.render(
      <PlanBar
        node={{ id: 1, title: 'Address book', type: 'Feature', state: 'New', fields: {}, children: [] }}
        left={0}
        top={0}
        width={200}
        height={48}
        colour="blue"
        dates="1 Jan – 14 Jan"
        segments={[]}
        onDragStart={onDragStart}
        onOpen={() => {}}
        onColour={() => {}}
        onRemove={() => {}}
        onPercent={() => {}}
        {...props}
      />,
    ),
  )
}

const icon = () => container.querySelector('svg[aria-label="Feature"]')

describe('PlanBar', () => {
  it('drops the type icon when the bar is narrow', () => {
    show({ width: 100 })
    expect(icon()).not.toBeNull()
    show({ width: 99 })
    expect(icon()).toBeNull()
    expect(container.textContent).toContain('Address book')
  })

  it("gives the icon the bar's colour instead of the type's", () => {
    show()
    const classes = [...(icon()?.classList ?? [])]
    expect(classes).toContain('text-(--plan)!')
    expect(classes).not.toContain('text-level-feature!')
  })

  it('shows the share of each sprint that has room for it', () => {
    show({
      segments: [
        { key: 'a', sprintName: 'Sprint 1', left: 0, width: 100, percent: 25 },
        { key: 'b', sprintName: 'Sprint 2', left: 100, width: 20, percent: 50 },
      ],
    })
    expect(container.querySelector('button[aria-label="Share of Sprint 1: 25%"]')?.textContent).toBe('25%')
    expect(container.querySelector('button[aria-label^="Share of Sprint 2"]')).toBeNull()
  })

  it('opens the item from its title only, and drags from the rest of the bar', () => {
    show()
    const title = [...container.querySelectorAll('span')].find((span) => span.textContent === 'Address book' && span.childElementCount === 0)
    const press = (element?: Element | null) => act(() => void element?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    press(title)
    expect(onDragStart).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'move', true)
    onDragStart.mockClear()
    press(container.querySelector('[role="button"]'))
    expect(onDragStart).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'move')
  })
})
