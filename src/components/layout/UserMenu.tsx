import { LogOut, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { firstNameFirst } from '../../lib/presentation.ts'
import { PersonAvatar } from '../person/Person.tsx'
import { useMe, type MeClient } from '../person/use-me.ts'

interface UserMenuProps {
  client: MeClient
  // Missing inside Azure DevOps, which owns the sign-in (D84).
  onSignOut?: () => void
}

// The signed-in user at the top right, with a menu to sign out. Sign out stays
// reachable even if the user can't be loaded.
export function UserMenu({ client, onSignOut }: UserMenuProps) {
  const { me, photo } = useMe(client)
  const name = me?.name
  const shown = name ? firstNameFirst(name) : undefined

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="ml-1 h-8 gap-2 px-1.5 sm:pr-2.5" aria-label={shown ? `Account: ${shown}` : 'Account'} />}
      >
        {name ? (
          <PersonAvatar
            name={name}
            src={photo}
            className="data-[size=sm]:size-6 *:data-[slot=avatar-fallback]:text-[0.5625rem]"
          />
        ) : (
          <UserRound />
        )}
        {shown && <span className="hidden max-w-48 truncate sm:inline">{shown}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {me && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-1.5">
                <span className="truncate text-sm font-medium text-foreground">{shown}</span>
                {me.email && me.email !== name && (
                  <span className="truncate text-xs font-normal">{me.email}</span>
                )}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            {onSignOut && <DropdownMenuSeparator />}
          </>
        )}
        {onSignOut && (
          <DropdownMenuItem className="cursor-pointer" onClick={onSignOut}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
