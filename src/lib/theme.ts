export type Theme = 'light' | 'dark'

const storageKey = 'sprintops.theme'

// public/theme.js sets the starting theme before the first paint.
export const currentTheme = (): Theme =>
  document.documentElement.classList.contains('dark') ? 'dark' : 'light'

// Also saved inside Azure DevOps, so the next start paints Azure DevOps' last theme.
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(storageKey, theme)
  } catch {
    // Storage is unavailable, so the choice lasts until the page reloads.
  }
}

// Inside Azure DevOps the app follows Azure DevOps' theme (D86). The page context
// names it at the start, and Azure DevOps sends a themeChanged event with the new
// theme's CSS variables when it changes.
export function followHostTheme(themeName: string | undefined) {
  const theme = themeFromName(themeName)
  if (theme) applyTheme(theme)
  window.addEventListener('themeChanged', (event) => {
    const changed = themeFromVariables((event as CustomEvent<{ data?: unknown } | undefined>).detail?.data)
    if (changed) applyTheme(changed)
  })
}

// Azure DevOps' themes are named like ms.vss-web.vsts-theme-dark and
// ms.vss-web.vsts-theme-hc-dark; the light theme has no "dark".
export function themeFromName(themeName: string | undefined): Theme | undefined {
  if (!themeName) return undefined
  return /dark/i.test(themeName) ? 'dark' : 'light'
}

// A theme is dark when its background-color variable is dark.
export function themeFromVariables(variables: unknown): Theme | undefined {
  if (!variables || typeof variables !== 'object') return undefined
  const background = (variables as Record<string, unknown>)['background-color']
  const rgb = typeof background === 'string' ? parseColor(background) : undefined
  if (!rgb) return undefined
  const [red, green, blue] = rgb
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128 ? 'dark' : 'light'
}

function parseColor(color: string): [number, number, number] | undefined {
  const hex = /^#([0-9a-f]{6})/i.exec(color.trim())
  if (hex) {
    const value = parseInt(hex[1], 16)
    return [value >> 16, (value >> 8) & 255, value & 255]
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color.trim())
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  return undefined
}
