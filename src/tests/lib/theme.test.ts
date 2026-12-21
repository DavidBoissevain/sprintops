// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, currentTheme, followHostTheme, subscribeTheme, themeFromName, themeFromVariables } from '../../lib/theme.ts'

describe('themeFromName', () => {
  it.each([
    ['ms.vss-web.vsts-theme', 'light'],
    ['ms.vss-web.vsts-theme-dark', 'dark'],
    ['ms.vss-web.vsts-theme-hc-dark', 'dark'],
    ['ms.vss-web.vsts-theme-hc-light', 'light'],
  ])('gives %j as %j', (name, theme) => {
    expect(themeFromName(name)).toBe(theme)
  })

  it('gives nothing without a name', () => {
    expect(themeFromName('')).toBeUndefined()
    expect(themeFromName(undefined)).toBeUndefined()
  })
})

describe('themeFromVariables', () => {
  it.each([
    ['rgba(255, 255, 255, 1)', 'light'],
    ['rgba(32, 31, 30, 1)', 'dark'],
    ['rgb(0 0 0)', 'dark'],
    ['#ffffff', 'light'],
    ['#1b1a19', 'dark'],
  ])('reads a background of %j as %j', (background, theme) => {
    expect(themeFromVariables({ 'background-color': background, 'text-primary-color': 'rgba(0, 0, 0, .9)' })).toBe(theme)
  })

  it('gives nothing without a background it can read', () => {
    expect(themeFromVariables(undefined)).toBeUndefined()
    expect(themeFromVariables({})).toBeUndefined()
    expect(themeFromVariables({ 'background-color': 'var(--palette-neutral-0)' })).toBeUndefined()
  })
})

describe('followHostTheme', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dark')
    localStorage.clear()
  })

  it('starts in Azure DevOps theme, saves it and follows its changes', () => {
    followHostTheme('ms.vss-web.vsts-theme-dark')
    expect(currentTheme()).toBe('dark')
    expect(localStorage.getItem('sprintops.theme')).toBe('dark')

    window.dispatchEvent(new CustomEvent('themeChanged', { detail: { data: { 'background-color': 'rgba(255, 255, 255, 1)' } } }))
    expect(currentTheme()).toBe('light')

    window.dispatchEvent(new CustomEvent('themeChanged', { detail: {} }))
    expect(currentTheme()).toBe('light')
  })
})

describe('subscribeTheme', () => {
  it('tells the button when the theme changes, until it unsubscribes', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)
    applyTheme('dark')
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    applyTheme('light')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
