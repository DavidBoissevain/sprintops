import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PersonName } from '../../components/person/Person.tsx'
import { firstNameFirst } from '../../lib/presentation.ts'
import { assigneeField, type ItemEdit } from '../backlog/edit/item-edits.ts'
import { Picker, type PickerOption } from '../backlog/item-dialog/Picker.tsx'
import type { BoardItem, BoardTask, Person } from './taskboard-logic.ts'

// What the cards need to change a field.
export interface CardEditing {
  // Who a card can be assigned to.
  people: Person[]
  onEdit: (item: BoardItem, field: string, value: ItemEdit['value']) => void
  // To the Recycle Bin, with Undo.
  onDelete: (task: BoardTask) => void
}

// A value on a card that can be clicked to change it, with the hover of the
// backlog's and sprints' titles.
export const cardValue =
  '-mx-1 -my-px flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1 py-px text-left ring-inset transition-colors outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring'

const pickerList = 'w-56'

// A nobody avatar, the size of PersonAvatar.
export function NobodyAvatar({ className }: { className?: string }) {
  return <span aria-hidden className={cn('size-5 shrink-0 rounded-full border border-dashed border-foreground/30', className)} />
}

// A person on a card, or `unassigned` when nobody is on it; `onPick` gets the one picked.
export function PersonPicker({
  person: chosen,
  people,
  onPick,
  className,
  unassigned,
  onOpenChange,
}: {
  person: Person | undefined
  people: Person[]
  onPick: (person: Person | undefined) => void
  className?: string
  unassigned: ReactNode
  onOpenChange?: (open: boolean) => void
}) {
  const current = chosen?.uniqueName.toLowerCase()
  const options: PickerOption[] = [
    {
      id: 'assignee:none',
      keywords: ['Unassigned'],
      content: <span className="text-muted-foreground">Unassigned</span>,
      checked: !current,
      pick: () => onPick(undefined),
    },
    ...people.map((person) => ({
      id: `assignee:${person.uniqueName}`,
      keywords: [firstNameFirst(person.displayName)],
      content: <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />,
      checked: person.uniqueName.toLowerCase() === current,
      pick: () => onPick(person),
    })),
  ]

  return (
    <Picker
      label="person"
      editable
      options={options}
      empty="Nobody found"
      triggerClassName={cn(cardValue, className)}
      contentClassName={pickerList}
      onOpenChange={onOpenChange}
    >
      {chosen ? <PersonName name={chosen.displayName} imageUrl={chosen.imageUrl} /> : unassigned}
    </Picker>
  )
}

// The item's assignee, saved as soon as it is picked.
export function AssigneePicker({
  item,
  editing,
  className,
  unassigned,
}: {
  item: BoardItem
  editing: CardEditing
  className?: string
  unassigned: ReactNode
}) {
  return (
    <PersonPicker
      person={item.assignedTo}
      people={editing.people}
      onPick={(person) => editing.onEdit(item, assigneeField, person)}
      className={className}
      unassigned={unassigned}
    />
  )
}
