import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PersonName } from '../../components/person/Person.tsx'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { firstNameFirst } from '../../lib/presentation.ts'
import { StatusIcon } from '../backlog/BacklogIcons.tsx'
import { assigneeField, stateField, type ItemEdit } from '../backlog/edit/item-edits.ts'
import { Picker, type PickerOption } from '../backlog/item-dialog/Picker.tsx'
import { statesQuery } from '../backlog/item-dialog/use-item-details.ts'
import type { BoardItem, Person } from './taskboard-logic.ts'

// What the cards need to change a field.
export interface CardEditing {
  client: Pick<AzureDevOpsClient, 'workItemTypeStates' | 'teamKey'>
  // Who a card can be assigned to.
  people: Person[]
  onEdit: (item: BoardItem, field: string, value: ItemEdit['value']) => void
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

// The item's state; with `iconOnly`, as on a task card, where the column already says it.
export function StatePicker({ item, editing, iconOnly = false }: { item: BoardItem; editing: CardEditing; iconOnly?: boolean }) {
  const states = useQuery(statesQuery(editing.client, item.type))
  const options: PickerOption[] = (states.data ?? []).map(({ name }) => ({
    id: `state:${name}`,
    keywords: [name],
    content: (
      <>
        <StatusIcon state={name} />
        <span className="truncate">{name}</span>
      </>
    ),
    checked: name === item.state,
    pick: () => editing.onEdit(item, stateField, name),
  }))

  return (
    <Picker
      label="state"
      editable
      searchable={false}
      options={options}
      empty={states.isError ? 'Could not load the states' : states.isPending ? 'Loading…' : 'Nothing found'}
      triggerClassName={cn(cardValue, iconOnly && 'shrink-0 p-0.5')}
      triggerLabel={iconOnly ? `State: ${item.state}` : undefined}
      contentClassName={pickerList}
    >
      <StatusIcon state={item.state} />
      {!iconOnly && <span className="truncate">{item.state}</span>}
    </Picker>
  )
}

// The item's assignee, or `unassigned` when nobody is on it.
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
  const current = item.assignedTo?.uniqueName.toLowerCase()
  const options: PickerOption[] = [
    {
      id: 'assignee:none',
      keywords: ['Unassigned'],
      content: <span className="text-muted-foreground">Unassigned</span>,
      checked: !current,
      pick: () => editing.onEdit(item, assigneeField, undefined),
    },
    ...editing.people.map((person) => ({
      id: `assignee:${person.uniqueName}`,
      keywords: [firstNameFirst(person.displayName)],
      content: <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />,
      checked: person.uniqueName.toLowerCase() === current,
      pick: () => editing.onEdit(item, assigneeField, person),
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
    >
      {item.assignedTo ? <PersonName name={item.assignedTo.displayName} imageUrl={item.assignedTo.imageUrl} /> : unassigned}
    </Picker>
  )
}
