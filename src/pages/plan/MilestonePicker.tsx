import { useQueries } from '@tanstack/react-query'
import { Check, EyeOff, Flag, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { retryOnReset } from '../../lib/azure-devops.ts'
import { includesTeam } from './plan-milestones.ts'
import type { MilestoneClient, Milestones } from './use-milestones.ts'

const row = 'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent'

// Which Delivery Plan holds the milestones. Plans that include this team come
// first; a new plan is offered only while none includes the team (D75).
export function MilestonePicker({ client, milestones }: { client: MilestoneClient; milestones: Milestones }) {
  const [open, setOpen] = useState(false)
  const list = milestones.plans.data ?? []
  // Each plan's teams are only in its details, read when the list opens.
  const details = useQueries({
    queries: list.map((plan) => ({
      queryKey: ['plan-milestones', 'plan', client.teamKey[0], plan.id],
      queryFn: () => retryOnReset(() => client.plan(plan.id)),
      enabled: open,
    })),
  })
  const mine = new Set(list.filter((_, index) => includesTeam(details[index]?.data, milestones.teamId)).map((plan) => plan.id))
  const sorted = [...list].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)))
  // "this team" only tells plans apart when other teams' plans are listed too.
  const markMine = mine.size > 0 && mine.size < list.length
  const checked = milestones.plans.isSuccess && milestones.teamId !== undefined && details.every((detail) => detail.isSuccess)
  const canCreate = checked && mine.size === 0

  function pick(id: string | undefined) {
    milestones.choose(id)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" className="text-muted-foreground" />}>
        <Flag />
        Milestones
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-1 p-1.5">
        <p className="px-2 pt-1 pb-0.5 text-xs text-muted-foreground">Show milestones from</p>
        {milestones.plans.isPending && <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading plans…</p>}
        {milestones.plans.isError && <p className="px-2 py-1.5 text-sm text-destructive">Could not load the plans.</p>}
        {sorted.map((plan) => (
          <button key={plan.id} type="button" className={row} onClick={() => pick(plan.id)}>
            <span className="min-w-0 flex-1 truncate">{plan.name}</span>
            {markMine && mine.has(plan.id) && <span className="shrink-0 text-xs text-muted-foreground">this team</span>}
            {plan.id === milestones.planId && <Check className="size-4 shrink-0" />}
          </button>
        ))}
        {(canCreate || milestones.planId) && <div className="my-1 h-px bg-border" />}
        {canCreate && (
          <button type="button" className={row} disabled={milestones.creating} onClick={() => { milestones.create(); setOpen(false) }}>
            <Plus className="size-4" />
            New Delivery Plan for this team
          </button>
        )}
        {milestones.planId && (
          <button type="button" className={`${row} text-muted-foreground`} onClick={() => pick(undefined)}>
            <EyeOff className="size-4" />
            Hide milestones
          </button>
        )}
      </PopoverContent>
    </Popover>
  )
}
