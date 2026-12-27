import { Link } from '@tanstack/react-router'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { TeamRef } from '../../lib/teams.ts'

// Opens the Settings page. The router marks the link as the current page while it is open.
export function SettingsLink({ team }: { team: TeamRef }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Settings"
            className="aria-[current=page]:bg-sidebar-accent"
            nativeButton={false}
            render={<Link to="/$project/$team/settings" params={{ project: team.project, team: team.team }} />}
          />
        }
      >
        <Settings />
      </TooltipTrigger>
      <TooltipContent side="bottom">Settings</TooltipContent>
    </Tooltip>
  )
}
