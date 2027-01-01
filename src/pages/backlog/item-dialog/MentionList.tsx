import { Popover } from '@base-ui/react/popover'
import { useEffect, useRef } from 'react'
import { PersonName } from '@/components/person/Person'
import { cn } from '@/lib/utils'
import { mentionOptionId, type MentionSuggestion } from './mention-suggestion.ts'

// The people to mention, at the "@" being typed. Looks like the Assignee list, but the
// focus stays in the editor, which handles the keys and closes it.
export function MentionList({ id, suggestion }: { id: string; suggestion: MentionSuggestion }) {
  const { people, active, anchor, setActive, pick } = suggestion
  const activeOption = useRef<HTMLDivElement>(null)

  useEffect(() => activeOption.current?.scrollIntoView({ block: 'nearest' }), [active])

  return (
    <Popover.Root open>
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} side="bottom" align="start" sideOffset={4} className="isolate z-50">
          <Popover.Popup
            initialFocus={false}
            finalFocus={false}
            // A press would take the focus, and so the caret, from the editor.
            onMouseDown={(event) => event.preventDefault()}
            className="w-64 rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden"
          >
            <div id={id} role="listbox" aria-label="Mention someone" className="no-scrollbar max-h-72 overflow-y-auto">
              {people.map((person, index) => (
                <div
                  key={person.id}
                  ref={index === active ? activeOption : undefined}
                  id={mentionOptionId(id, index)}
                  role="option"
                  aria-selected={index === active}
                  onMouseMove={() => setActive(index)}
                  onClick={() => pick(person)}
                  className={cn('flex cursor-pointer items-center rounded-lg px-2 py-1.5 select-none', index === active && 'bg-muted')}
                >
                  <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />
                </div>
              ))}
              {people.length === 0 && <p className="px-2 py-1.5 text-muted-foreground">Nobody found</p>}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
