import { CalendarRange, ChartGantt } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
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

export type SidebarPage = 'backlog' | 'plan' | 'sprints'

interface AppSidebarProps {
  client: TeamsClient
  team: TeamRef
  page: SidebarPage
  onNavigate: (page: SidebarPage) => void
  onTeamChange: (team: TeamRef) => void
  width: number
  onWidthChange: (width: number) => void
}

// Sign out is in the account menu at the top right (D73).
export function AppSidebar({ client, team, page, onNavigate, onTeamChange, width, onWidthChange }: AppSidebarProps) {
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
            <SidebarMenuItem>
              <SidebarMenuButton isActive={page === 'sprints'} tooltip="Sprints" onClick={() => onNavigate('sprints')}>
                <CalendarRange />
                <span>Sprints</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarResizeRail width={width} onWidthChange={onWidthChange} />
    </Sidebar>
  )
}
