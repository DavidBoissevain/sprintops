import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PersonName } from '../../../components/person/Person.tsx'
import type { Identity } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'

const countLabel = (count: number) => (count === 1 ? 'Add 1 person' : `Add ${count} people`)

// "Add people" (D83): the list stays open while people are ticked, and the button below
// it adds them all at once.
export function AddPeople({
  people,
  onAdd,
  variant = 'outline',
  size = 'default',
}: {
  people: Identity[]
  onAdd: (people: Identity[]) => void
  variant?: 'outline' | 'default'
  size?: 'default' | 'lg'
}) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const chosen = people.filter(({ id }) => picked.has(id))

  function change(next: boolean) {
    setOpen(next)
    if (!next) setPicked(new Set())
  }

  function toggle(id: string) {
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger render={<Button variant={variant} size={size} />}>
        <UserPlus />
        Add people
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-0 p-0">
        <Command>
          <CommandInput placeholder="Find people…" aria-label="Find people" />
          {/* Only the people scroll, so the button stays in view below them. */}
          <CommandList className="max-h-none">
            <CommandEmpty>Nobody else on the team or the backlog</CommandEmpty>
            <CommandGroup className="no-scrollbar max-h-64 scroll-py-1 overflow-auto">
              {people.map((person) => (
                <CommandItem
                  key={person.id}
                  value={`person:${person.id}`}
                  keywords={[firstNameFirst(person.displayName), person.uniqueName]}
                  data-checked={picked.has(person.id)}
                  onSelect={() => toggle(person.id)}
                >
                  <PersonName name={person.displayName} imageUrl={person.imageUrl} className="min-w-0 flex-1 gap-2" />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        <div className="border-t p-2">
          <Button
            className="w-full"
            disabled={!chosen.length}
            onClick={() => {
              onAdd(chosen)
              change(false)
            }}
          >
            {chosen.length ? countLabel(chosen.length) : 'Tick the people to add'}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
