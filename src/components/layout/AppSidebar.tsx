import { LogOut } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import type { TeamRef, TeamsClient } from '../../lib/teams.ts'
import { BacklogIcon } from './BacklogIcon.tsx'
import { SidebarResizeRail } from './SidebarResizeRail.tsx'
import { TeamSwitcher } from './TeamSwitcher.tsx'

interface AppSidebarProps {
  client: TeamsClient
  team: TeamRef
  onTeamChange: (team: TeamRef) => void
  width: number
  onWidthChange: (width: number) => void
  onSignOut: () => void
}

export function AppSidebar({ client, team, onTeamChange, width, onWidthChange, onSignOut }: AppSidebarProps) {
  return (
    <Sidebar
      variant="inset"
      collapsible="icon"
      className="top-(--header-height) h-[calc(100svh-var(--header-height))]!"
    >
      <SidebarHeader>
        <TeamSwitcher client={client} team={team} onTeamChange={onTeamChange} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton isActive tooltip="Backlog" render={<a href="/" />}>
                <BacklogIcon />
                <span>Backlog</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className="text-muted-foreground" tooltip="Sign out" onClick={onSignOut}>
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarResizeRail width={width} onWidthChange={onWidthChange} />
    </Sidebar>
  )
}
