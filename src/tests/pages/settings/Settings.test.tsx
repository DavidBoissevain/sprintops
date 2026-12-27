// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Settings } from '../../../pages/settings/Settings.tsx'

let container: HTMLElement
let root: Root
const onSnapChange = vi.fn()
const onBarLookChange = vi.fn()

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

const show = (props: Partial<ComponentProps<typeof Settings>> = {}) =>
  act(() => root.render(<Settings snap="sprint" onSnapChange={onSnapChange} barLook="subtle" onBarLookChange={onBarLookChange} {...props} />))

const checked = (group: string) =>
  [...container.querySelectorAll(`[aria-labelledby="${group}-title"] [role=radio]`)].map((radio) => [
    document.getElementById(radio.getAttribute('aria-labelledby') ?? '')?.textContent,
    radio.getAttribute('aria-checked'),
  ])

describe('Settings', () => {
  it('shows what bars snap to now', () => {
    show({ snap: 'day' })
    expect(checked('snap')).toEqual([
      ['Sprints', 'false'],
      ['Days', 'true'],
    ])
  })

  it('shows how much colour bars have now', () => {
    show({ barLook: 'medium' })
    expect(checked('bar-look')).toEqual([
      ['Subtle', 'false'],
      ['Medium', 'true'],
      ['Strong', 'false'],
    ])
  })

  it('changes it with a click anywhere on the other card', () => {
    show()
    act(() => container.querySelector<HTMLElement>('#snap-day-note')?.click())
    expect(onSnapChange).toHaveBeenCalledExactlyOnceWith('day')
    expect(onBarLookChange).not.toHaveBeenCalled()
    act(() => container.querySelector<HTMLElement>('#bar-look-strong-note')?.click())
    expect(onBarLookChange).toHaveBeenCalledExactlyOnceWith('strong')
    expect(onSnapChange).toHaveBeenCalledOnce()
  })
})
