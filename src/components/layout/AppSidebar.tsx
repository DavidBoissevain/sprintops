import { ChartGantt, LogOut } from 'lucide-react'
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

export type SidebarPage = 'backlog' | 'plan'

interface AppSidebarProps {
  client: TeamsClient
  team: TeamRef
  page: SidebarPage
  onNavigate: (page: SidebarPage) => void
  onTeamChange: (team: TeamRef) => void
  width: number
  onWidthChange: (width: number) => void
  onSignOut: () => void
}

export function AppSidebar({ client, team, page, onNavigate, onTeamChange, width, onWidthChange, onSignOut }: AppSidebarProps) {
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
              <SidebarMenuButton isActive={page === 'backlog'} tooltip="Backlog" onClick={() => onNavigate('backlog')}>
                <BacklogIcon />
                <span>Backlog</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton isActive={page === 'plan'} tooltip="Delivery plan" onClick={() => onNavigate('plan')}>
                <ChartGantt />
                <span>Delivery plan</span>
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
