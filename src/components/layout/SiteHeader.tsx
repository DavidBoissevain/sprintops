import { Link } from '@tanstack/react-router'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { Logo } from './Logo.tsx'
import { SidebarToggle } from './SidebarToggle.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'
import { UserMenu, type UserMenuClient } from './UserMenu.tsx'

interface SiteHeaderProps {
  client: UserMenuClient
  // The home page has no sidebar, so its toggle is hidden there, keeping its space
  // so the logo doesn't move between pages (D64).
  home: boolean
  refreshLabel: string
  refreshing: boolean
  onRefresh: () => void
  // Missing inside Azure DevOps, which owns the sign-in (D84).
  onSignOut?: () => void
}

// Follows the header in shadcn's sidebar-16 block, which sits above the sidebar.
// The team is chosen at the top of the sidebar (D46). The logo links to the home page (D80).
// The signed-in user and Sign out are at the top right, on every page (D73).
export function SiteHeader({ client, home, refreshLabel, refreshing, onRefresh, onSignOut }: SiteHeaderProps) {
  return (
    <header className="flex h-(--header-height) w-full shrink-0 items-center gap-2 px-4">
      <SidebarToggle className={home ? 'invisible' : undefined} />
      <Button
        variant="ghost"
        aria-label="Home"
        className="px-1.5 text-lg font-bold"
        nativeButton={false}
        render={<Link to="/projects" />}
      >
        <Logo />
      </Button>
      <div className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={refreshLabel}
                disabled={refreshing}
                onClick={onRefresh}
              />
            }
          >
            <RefreshCw className={cn(refreshing && 'animate-spin')} />
          </TooltipTrigger>
          <TooltipContent side="bottom">{refreshLabel}</TooltipContent>
        </Tooltip>
        <ThemeToggle />
        <UserMenu client={client} onSignOut={onSignOut} />
      </div>
    </header>
  )
}
