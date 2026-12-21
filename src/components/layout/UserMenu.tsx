import { useQuery } from '@tanstack/react-query'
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
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toMe } from '../../lib/me.ts'
import { firstNameFirst } from '../../lib/presentation.ts'
import { PersonAvatar } from '../person/Person.tsx'

export type UserMenuClient = Pick<AzureDevOpsClient, 'connectionData' | 'picture'>

interface UserMenuProps {
  client: UserMenuClient
  // Missing inside Azure DevOps, which owns the sign-in (D84).
  onSignOut?: () => void
}

// The signed-in user at the top right, with a menu to sign out. Sign out stays
// reachable even if the user can't be loaded.
export function UserMenu({ client, onSignOut }: UserMenuProps) {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => toMe(await client.connectionData()),
    staleTime: Infinity,
  })

  // Whether the PAT may read a person's photo is untested, so initials stay as the fallback.
  const id = me.data?.id
  const picture = useQuery({
    queryKey: ['me-picture', id],
    queryFn: async () => {
      const blob = await client.picture(id!)
      return blob ? URL.createObjectURL(blob) : null
    },
    enabled: Boolean(id),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })

  const name = me.data?.name
  const shown = name ? firstNameFirst(name) : undefined

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="ml-1 h-8 gap-2 px-1.5 sm:pr-2.5" aria-label={shown ? `Account: ${shown}` : 'Account'} />}
      >
        {name ? (
          <PersonAvatar
            name={name}
            src={picture.data ?? undefined}
            className="data-[size=sm]:size-6 *:data-[slot=avatar-fallback]:text-[0.5625rem]"
          />
        ) : (
          <UserRound />
        )}
        {shown && <span className="hidden max-w-48 truncate sm:inline">{shown}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {me.data && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-1.5">
                <span className="truncate text-sm font-medium text-foreground">{shown}</span>
                {me.data.email && me.data.email !== name && (
                  <span className="truncate text-xs font-normal">{me.data.email}</span>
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
