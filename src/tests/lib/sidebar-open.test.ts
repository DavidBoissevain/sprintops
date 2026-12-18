// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { loadSidebarOpen, saveSidebarOpen } from '../../lib/sidebar-width.ts'

afterEach(() => localStorage.clear())

describe('sidebar open state', () => {
  it('starts expanded when nothing is saved', () => {
    expect(loadSidebarOpen()).toBe(true)
  })

  it('stays collapsed after a reload', () => {
    saveSidebarOpen(false)
    expect(loadSidebarOpen()).toBe(false)
  })

  it('stays expanded after a reload', () => {
    saveSidebarOpen(false)
    saveSidebarOpen(true)
    expect(loadSidebarOpen()).toBe(true)
  })
})
