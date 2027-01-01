import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import type { TeamRef } from '../../lib/teams.ts'
import { FullScreenToggle } from './FullScreenToggle.tsx'
import { Logo } from './Logo.tsx'
import { SettingsLink } from './SettingsLink.tsx'
import { SidebarToggle } from './SidebarToggle.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'
import type { MeClient } from '../person/use-me.ts'
import { UserMenu } from './UserMenu.tsx'

interface SiteHeaderProps {
  client: MeClient
  team: TeamRef
  // The home page has no sidebar, so its toggle is hidden there, keeping its space
  // so the logo doesn't move between pages (D64).
  home: boolean
  // Missing inside Azure DevOps, which owns the sign-in and shows the user (D84).
  onSignOut?: () => void
}

// Follows the header in shadcn's sidebar-16 block, which sits above the sidebar.
// The team is chosen at the top of the sidebar (D46). The logo links to the home page (D80).
// At the right: full screen inside Azure DevOps (D85), the settings (D95), the theme (D86),
// and outside Azure DevOps the signed-in user with Sign out (D73, D85).
export function SiteHeader({ client, team, home, onSignOut }: SiteHeaderProps) {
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
        <FullScreenToggle />
        <SettingsLink team={team} />
        <ThemeToggle />
        {onSignOut && <UserMenu client={client} onSignOut={onSignOut} />}
      </div>
    </header>
  )
}
