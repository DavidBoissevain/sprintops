import { Moon, Sun } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { applyTheme, currentTheme, subscribeTheme } from '../../lib/theme.ts'

// Switches SprintWorks only. Inside Azure DevOps, Azure DevOps' theme also sets it (D86).
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme)
  const nextTheme = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${nextTheme} mode`

  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => applyTheme(nextTheme)} />}>
        {theme === 'dark' ? <Sun /> : <Moon />}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
