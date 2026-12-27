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
        look="subtle"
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

describe('PlanBar', () => {
  it('shows the title without an icon, also when finished', () => {
    show()
    expect(container.textContent).toContain('Address book')
    expect(container.querySelector('svg')).toBeNull()
    show({ finished: true })
    expect(container.querySelector('svg')).toBeNull()
  })

  it('shows as much colour as chosen, except when finished', () => {
    const classesIn = (props: Partial<ComponentProps<typeof PlanBar>>) =>
      (['subtle', 'medium', 'strong'] as const).map((look) => {
        show({ ...props, look, segments: [{ key: 'a', sprintName: 'Sprint 1', left: 0, width: 100, percent: 25 }] })
        return `${container.querySelector('[role="button"]')?.className} / ${container.querySelector('button')?.className}`
      })
    const [subtle, medium, strong] = classesIn({})
    expect(subtle).toContain('bg-card')
    expect(medium).toContain('bg-[color-mix(')
    expect(strong).toContain('bg-(--plan-solid)')
    // The percentage is readable on the fill.
    expect(subtle.split(' / ')[1]).toContain('text-muted-foreground')
    expect(strong.split(' / ')[1]).not.toContain('text-muted-foreground')

    const finished = classesIn({ finished: true })
    expect(new Set(finished).size).toBe(1)
    expect(finished[0]).toContain('bg-muted')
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

  it('keeps the title in the same place with and without a percentage', () => {
    const segment = { key: 'a', sprintName: 'Sprint 1', left: 0, width: 100 }
    const titleClass = () => container.querySelector('.sticky')?.className
    show({ segments: [segment] })
    const empty = titleClass()
    expect(empty).toContain('-translate-y-2')
    show({ segments: [{ ...segment, percent: 25 }] })
    expect(titleClass()).toBe(empty)
  })

  it('gives the title a second line only without percentages under it', () => {
    const title = () => container.querySelector('.sticky > span')
    show({ segments: [{ key: 'a', sprintName: 'Sprint 1', left: 0, width: 100 }] })
    expect(title()?.classList).toContain('truncate')
    expect(title()?.classList).not.toContain('line-clamp-2')
    show({ segments: [] })
    expect(title()?.classList).toContain('line-clamp-2')
    expect(title()?.classList).not.toContain('truncate')
    expect(container.querySelector('.sticky')?.classList).not.toContain('-translate-y-2')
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

  it('locks a finished bar, which still opens from its title', async () => {
    const onOpen = vi.fn()
    show({ finished: true, onOpen })
    const bar = container.querySelector('[role="button"]')
    const title = [...container.querySelectorAll('span')].find((span) => span.textContent === 'Address book' && span.childElementCount === 0)
    expect(bar?.getAttribute('aria-label')).toContain(', finished')
    expect(container.querySelector('.cursor-ew-resize')).toBeNull()
    act(() => void bar?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    act(() => void title?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    expect(onDragStart).not.toHaveBeenCalled()
    act(() => title?.click())
    expect(onOpen).toHaveBeenCalledOnce()

    await act(async () => void bar?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
    const menu = [...document.querySelectorAll('[role="menuitem"]')].map((element) => element.textContent)
    expect(menu).toEqual(['Colour'])
  })

  it('names how many bars the menu removes, and ticks no colour when they differ', async () => {
    const openMenu = async () => {
      await act(async () => void container.querySelector('[role="button"]')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
      const menuItem = (text: string) => [...document.querySelectorAll('[role="menuitem"]')].find((element) => element.textContent?.includes(text))
      await act(async () => void (menuItem('Colour') as HTMLElement).click())
      return { remove: menuItem('Remove'), blue: menuItem('Blue') }
    }
    show({ selected: true, count: 3, mixedColours: true })
    expect(container.querySelector('[role="button"]')?.getAttribute('aria-label')).toContain(', selected')
    const mixed = await openMenu()
    expect(mixed.remove?.textContent).toBe('Remove 3 items from plan')
    expect(mixed.blue).toBeDefined()
    expect(mixed.blue?.querySelector('svg')).toBeNull()

    show()
    const { remove, blue } = await openMenu()
    expect(remove?.textContent).toBe('Remove from plan')
    expect(blue?.querySelector('svg')).not.toBeNull()
  })
})
