import { Link } from '@tanstack/react-router'
import { CalendarRange, ChartGantt, SquareKanban } from 'lucide-react'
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

// Settings opens from the header, so no page in the sidebar is marked there (D95).
export type SidebarPage = 'backlog' | 'taskboard' | 'plan' | 'sprints' | 'settings'

interface AppSidebarProps {
  client: TeamsClient
  team: TeamRef
  page: SidebarPage
  onTeamChange: (team: TeamRef) => void
  width: number
  onWidthChange: (width: number) => void
}

// Sign out is in the account menu at the top right (D73). The pages are links,
// so they can open in a new tab (D80).
export function AppSidebar({ client, team, page, onTeamChange, width, onWidthChange }: AppSidebarProps) {
  const params = { project: team.project, team: team.team }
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
              <SidebarMenuButton
                isActive={page === 'backlog'}
                tooltip="Backlog"
                render={<Link to="/$project/$team/backlog" params={params} />}
              >
                <BacklogIcon />
                <span>Backlog</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={page === 'taskboard'}
                tooltip="Taskboard"
                // On the taskboard itself, the picked sprint stays.
                render={<Link to="/$project/$team/taskboard" params={params} search={({ sprint }) => ({ sprint })} />}
              >
                <SquareKanban />
                <span>Taskboard</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={page === 'plan'}
                tooltip="Delivery plan"
                render={<Link to="/$project/$team/plan" params={params} />}
              >
                <ChartGantt />
                <span>Delivery plan</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={page === 'sprints'}
                tooltip="Sprints"
                render={<Link to="/$project/$team/sprints" params={params} />}
              >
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
