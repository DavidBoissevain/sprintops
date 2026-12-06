import { useQuery } from '@tanstack/react-query'
import { ChevronsUpDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import { groupByProject, isSameTeam, loadTeams, teamInitials, type TeamRef, type TeamsClient } from '../../lib/teams.ts'

const teamsStaleTime = 60 * 60 * 1000

interface TeamSwitcherProps {
  client: TeamsClient
  team: TeamRef
  onTeamChange: (team: TeamRef) => void
}

// Project and team together, since team names can repeat across projects.
const teamValue = ({ project, team }: TeamRef) => `${project}/${team}`

function TeamTile({ name, current, className }: { name: string; current: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex aspect-square shrink-0 items-center justify-center rounded-md font-semibold',
        current ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'bg-muted text-muted-foreground',
        className,
      )}
    >
      {teamInitials(name)}
    </span>
  )
}

// Follows the team switcher in shadcn's sidebar blocks, with a searchable list,
// because the PAT can see dozens of teams.
export function TeamSwitcher({ client, team, onTeamChange }: TeamSwitcherProps) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const [open, setOpen] = useState(false)
  const collapsed = state === 'collapsed' && !isMobile

  const teams = useQuery({
    queryKey: ['teams'],
    queryFn: () => loadTeams(client),
    enabled: open,
    staleTime: teamsStaleTime,
  })

  // The list loads or mounts after the popover opens, so cmdk's own scroll to the
  // selected item has already run. Bring the current team into view once it's there.
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open && teams.data) listRef.current?.querySelector('[data-checked="true"]')?.scrollIntoView({ block: 'center' })
  }, [open, teams.data])

  function pick(next: TeamRef) {
    setOpen(false)
    // On a phone the sidebar is a sheet over the backlog, so close it to show the new team.
    if (isMobile) setOpenMobile(false)
    if (!isSameTeam(next, team)) onTeamChange(next)
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <SidebarMenuButton
            size="lg"
            tooltip={`${team.project} / ${team.team}`}
            aria-label={`Team: ${team.team}, in ${team.project}. Switch team`}
            className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
            render={<PopoverTrigger />}
          >
            <TeamTile name={team.team} current className="size-8 text-xs" />
            <span className="grid flex-1 text-left leading-tight">
              <span className="truncate font-medium">{team.team}</span>
              <span className="truncate text-xs text-muted-foreground">{team.project}</span>
            </span>
            <ChevronsUpDown className="ml-auto text-muted-foreground" />
          </SidebarMenuButton>
          <PopoverContent
            side={collapsed ? 'right' : 'bottom'}
            align="start"
            className="w-72 min-w-(--anchor-width) gap-0 p-0"
          >
            <Command defaultValue={teamValue(team)}>
              <CommandInput placeholder="Find a team…" aria-label="Find a team" />
              <CommandList ref={listRef} className="max-h-90">
                {teams.isPending && <p className="px-2 py-6 text-center text-muted-foreground">Loading teams…</p>}
                {teams.isError && (
                  <div role="alert" className="flex flex-col items-center gap-1 px-2 py-6 text-center">
                    <p>Could not load the teams.</p>
                    <Button variant="link" size="sm" onClick={() => teams.refetch()}>
                      Try again
                    </Button>
                  </div>
                )}
                {teams.data && (
                  <>
                    <CommandEmpty>No team found</CommandEmpty>
                    {groupByProject(teams.data).map((group) => (
                      <CommandGroup key={group.project} heading={group.project}>
                        {group.teams.map((option) => {
                          const current = isSameTeam(option, team)
                          return (
                            <CommandItem
                              key={option.team}
                              value={teamValue(option)}
                              keywords={[option.project, option.team]}
                              data-checked={current}
                              onSelect={() => pick(option)}
                            >
                              <TeamTile name={option.team} current={current} className="size-6 text-[10px]" />
                              <span className="truncate">{option.team}</span>
                            </CommandItem>
                          )
                        })}
                      </CommandGroup>
                    ))}
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
