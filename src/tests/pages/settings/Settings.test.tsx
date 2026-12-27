// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Settings } from '../../../pages/settings/Settings.tsx'

let container: HTMLElement
let root: Root
const onSnapChange = vi.fn()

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

const checked = () =>
  [...container.querySelectorAll('[role=radio]')].map((radio) => [
    document.getElementById(radio.getAttribute('aria-labelledby') ?? '')?.textContent,
    radio.getAttribute('aria-checked'),
  ])

describe('Settings', () => {
  it('shows what bars snap to now', () => {
    act(() => root.render(<Settings snap="day" onSnapChange={onSnapChange} />))
    expect(checked()).toEqual([
      ['Sprints', 'false'],
      ['Days', 'true'],
    ])
  })

  it('changes it with a click anywhere on the other card', () => {
    act(() => root.render(<Settings snap="sprint" onSnapChange={onSnapChange} />))
    act(() => container.querySelector<HTMLElement>('#snap-day-note')?.click())
    expect(onSnapChange).toHaveBeenCalledExactlyOnceWith('day')
  })
})
