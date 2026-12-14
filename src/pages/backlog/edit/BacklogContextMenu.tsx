import { useQueries } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactElement, type ReactNode } from 'react'
import { PersonName } from '@/components/person/Person'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { StatusIcon } from '../BacklogIcons.tsx'
import { changesFor, sharedStates, shownValue, type ItemChange } from './bulk-edits.ts'
import { EffortDialog } from './EffortDialog.tsx'
import { assigneeField, iterationField, iterationOptions, noSprintPath, peopleFromBacklog, stateField, type ItemEdit } from './item-edits.ts'
import { statesQuery, useIterations } from '../item-dialog/use-item-details.ts'

// Matches no option, so nothing is ticked when the items differ.
const mixed = 'mixed'
const item = 'cursor-pointer'
const list = 'max-h-80 w-56 shadow-lg'

interface Option {
  key: string
  content: ReactNode
  value: ItemEdit['value']
}

// A submenu of values. The one every item has is ticked, and picking it does nothing.
function ValueMenu({
  label,
  disabled,
  options,
  checked,
  empty,
  onPick,
}: {
  label: string
  disabled?: boolean
  options: Option[]
  checked: string
  empty?: string
  onPick: (option: Option) => void
}) {
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger disabled={disabled} className={item}>
        {label}
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className={list}>
        {options.length === 0 ? (
          <ContextMenuItem disabled>{empty}</ContextMenuItem>
        ) : (
          <ContextMenuRadioGroup
            value={checked}
            onValueChange={(key: string) => {
              const option = options.find((candidate) => candidate.key === key)
              if (option) onPick(option)
            }}
          >
            {options.map((option) => (
              <ContextMenuRadioItem key={option.key} value={option.key} closeOnClick className={item}>
                {option.content}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        )}
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}

// The key of the option every node has, or `mixed`.
const sharedKey = (nodes: BacklogNode[], keyOf: (node: BacklogNode) => string) => {
  const keys = new Set(nodes.map(keyOf))
  return keys.size === 1 ? [...keys][0] : mixed
}

interface BacklogContextMenuProps {
  // The selected rows, top to bottom.
  selected: BacklogNode[]
  // The team's backlog, for the people who can be assigned.
  tree: BacklogNode[]
  effortField: string
  // The Effort column's name, such as Story Points, or undefined when the team has no effort field.
  effortLabel?: string
  client: Pick<AzureDevOpsClient, 'iterations' | 'workItemTypeStates' | 'teamKey'>
  onEdit: (changes: ItemChange[]) => void
  // Opens the delete dialog for the selected rows.
  onDelete: () => void
  // Each type to the type a new child of it gets (D63).
  childTypes: Record<string, string>
  // Opens the dialog for a new child of `parent`.
  onAdd: (parent: BacklogNode, type: string) => void
  // The rows' list, which the menu opens on.
  children: ReactElement
}

// Right-click on a row adds a child to it (D63), edits State, Assignee, Effort or
// Iteration of every selected row (D60), or deletes them (D61).
export function BacklogContextMenu({
  selected,
  tree,
  effortField,
  effortLabel,
  client,
  onEdit,
  onDelete,
  childTypes,
  onAdd,
  children,
}: BacklogContextMenuProps) {
  const [open, setOpen] = useState(false)
  const [editingEffort, setEditingEffort] = useState(false)

  // Loaded on the first right-click, and shared with the dialog's cache.
  const types = [...new Set(selected.map((node) => node.type))]
  const stateLists = useQueries({
    queries: types.map((type) => statesQuery(client, type, open)),
    combine: (results) => ({
      pending: results.some((result) => result.isPending),
      failed: results.some((result) => result.isError),
      states: results.every((result) => result.data) ? sharedStates(results.map((result) => result.data ?? [])) : [],
    }),
  })
  const iterations = useIterations(client, open)
  const people = useMemo(() => (open ? peopleFromBacklog(tree) : []), [open, tree])

  const edit = (field: string, valueFor: (node: BacklogNode) => ItemEdit['value'], nodes = selected) => {
    const changes = changesFor(nodes, field, valueFor)
    if (changes.length > 0) onEdit(changes)
  }

  const stateOptions: Option[] = stateLists.states.map(({ name }) => ({
    key: name,
    value: name,
    content: (
      <>
        <StatusIcon state={name} />
        <span className="truncate">{name}</span>
      </>
    ),
  }))

  const assigneeOptions: Option[] = [
    { key: 'none', value: undefined, content: <span className="text-muted-foreground">Unassigned</span> },
    ...people.map((person) => ({
      key: person.uniqueName.toLowerCase(),
      value: person,
      content: <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />,
    })),
  ]
  const assigneeKey = (node: BacklogNode) => (shownValue(node, assigneeField) as string | undefined)?.toLowerCase() ?? 'none'

  // Items without a path can't be given "No sprint", since it is the root of their own path.
  const withPath = selected.filter((node) => typeof shownValue(node, iterationField) === 'string')
  const { sprints } = iterationOptions(iterations.data ?? [], '')
  const iterationOptionsList: Option[] = iterations.data
    ? [
        { key: 'none', value: undefined, content: <span className="text-muted-foreground">No sprint</span> },
        ...sprints.map((sprint) => ({
          key: sprint.path,
          value: sprint.path,
          content: (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{sprint.name}</span>
              {sprint.dates && <span className="text-xs text-muted-foreground">{sprint.dates}</span>}
            </span>
          ),
        })),
      ]
    : []
  const iterationKey = (node: BacklogNode) => {
    const path = shownValue(node, iterationField) as string | undefined
    return path?.includes('\\') ? path : 'none'
  }

  // Only for one row: a child has one parent.
  const [only] = selected
  const childType = selected.length === 1 ? childTypes[only.type] : undefined

  const efforts = new Set(selected.map((node) => shownValue(node, effortField)))
  const sharedEffort = efforts.size === 1 ? [...efforts][0] : undefined

  return (
    <>
      <ContextMenu
        open={open}
        onOpenChange={(next, details) => {
          // Only a row opens the menu; the browser's own menu shows elsewhere.
          if (next && !(details.event.target instanceof Element && details.event.target.closest('[role="row"]'))) {
            details.cancel()
            return
          }
          setOpen(next)
        }}
      >
        <ContextMenuTrigger render={children} className="select-auto" />
        <ContextMenuContent className="w-52">
          <ContextMenuGroup>
            <ContextMenuLabel className="truncate">{selected.length === 1 ? selected[0].title : `${selected.length} items`}</ContextMenuLabel>
          </ContextMenuGroup>
          <ContextMenuSeparator />
          {childType && (
            <>
              <ContextMenuItem className={item} onClick={() => onAdd(only, childType)}>
                <Plus />
                Add {childType}
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          )}
          <ValueMenu
            label="State"
            // Greyed out once loaded, when the selected types share no state.
            disabled={!stateLists.pending && !stateLists.failed && stateOptions.length === 0}
            options={stateOptions}
            checked={sharedKey(selected, (node) => node.state)}
            empty={stateLists.failed ? 'Could not load the states' : 'Loading…'}
            onPick={(option) => edit(stateField, () => option.value)}
          />
          <ValueMenu
            label="Assignee"
            options={assigneeOptions}
            checked={sharedKey(selected, assigneeKey)}
            onPick={(option) => edit(assigneeField, () => option.value)}
          />
          {effortLabel && (
            <ContextMenuItem className={item} onClick={() => setEditingEffort(true)}>
              {effortLabel}…
            </ContextMenuItem>
          )}
          <ValueMenu
            label="Iteration"
            options={iterationOptionsList}
            checked={sharedKey(withPath, iterationKey)}
            empty={iterations.isError ? 'Could not load the sprints' : 'Loading…'}
            onPick={(option) =>
              edit(iterationField, (node) => (option.key === 'none' ? noSprintPath(shownValue(node, iterationField) as string) : option.value), withPath)
            }
          />
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" className={item} onClick={onDelete}>
            <Trash2 />
            Delete
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {editingEffort && (
        <EffortDialog
          effort={typeof sharedEffort === 'number' ? sharedEffort : undefined}
          mixed={efforts.size > 1}
          count={selected.length}
          label={effortLabel ?? 'Effort'}
          onSave={(effort) => edit(effortField, () => effort)}
          onClose={() => setEditingEffort(false)}
        />
      )}
    </>
  )
}
