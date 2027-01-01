import { ChevronDown, ListFilter, Search, X } from 'lucide-react'
import { use, useMemo, useState } from 'react'
import { PersonAvatar } from '@/components/person/Person'
import { CurrentBadge } from '@/components/sprint/CurrentBadge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Toggle } from '@/components/ui/toggle'
import { cn } from '@/lib/utils'
import type { Iteration } from '../../../lib/azure-devops.ts'
import {
  activeFilterCount,
  clearFacet,
  countItems,
  currentSprintValue,
  emptyFilter,
  facetLabels,
  facetOptions,
  facets,
  facetValueLabel,
  filterRows,
  isFiltering,
  toggleValue,
  type BacklogFilter,
  type Facet,
} from './backlog-filter.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { StatusIcon, TypeIcon } from '../BacklogIcons.tsx'
import { StateCategoriesContext } from '../state-categories.ts'

interface FilterProps {
  tree: BacklogNode[]
  types: string[]
  // The team's sprints, to order the Iteration list by date. Empty until loaded.
  iterations: Iteration[]
  filter: BacklogFilter
  onChange: (filter: BacklogFilter) => void
}

// One button per field, like the filter bar in Azure DevOps. The list stays open
// while values are picked. The Iteration list opens on the current sprint.
function FacetButton({ facet, tree, types, iterations, filter, onChange }: FilterProps & { facet: Facet }) {
  const [open, setOpen] = useState(false)
  const categories = use(StateCategoriesContext)
  const selected = filter.selected[facet] ?? []
  const options = useMemo(
    () => (open ? facetOptions(tree, facet, types, iterations, categories) : []),
    [open, tree, facet, types, iterations, categories],
  )
  const current = facet === 'iteration' ? currentSprintValue(options, iterations) : undefined
  const label = facetLabels[facet]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(selected.length > 0 && 'border-primary/40 bg-primary/5 hover:bg-primary/10')}
          />
        }
      >
        {label}
        {selected.length > 0 && (
          <span className="max-w-40 truncate text-primary">
            {facetValueLabel(facet, selected[0])}
            {selected.length > 1 && ` +${selected.length - 1}`}
          </span>
        )}
        <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
      </PopoverTrigger>
      {/* The Iteration list is wider, for the sprints' dates. */}
      <PopoverContent align="start" className={cn('gap-0 p-0', facet === 'iteration' ? 'w-auto max-w-md min-w-64' : 'w-64')}>
        {/* Keyed so the highlight moves to the current sprint once the sprints load. */}
        <Command key={current} defaultValue={current && `${facet}:${current}`}>
          <CommandInput placeholder={`Find ${label.toLowerCase()}…`} aria-label={`Find ${label.toLowerCase()}`} />
          {/* Only the values scroll, so "Clear" stays in view below them. */}
          <CommandList className="max-h-none">
            <CommandEmpty>Nothing found</CommandEmpty>
            <CommandGroup className="no-scrollbar max-h-64 scroll-py-1 overflow-auto">
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`${facet}:${option.value}`}
                  keywords={[option.label]}
                  data-checked={selected.includes(option.value)}
                  onSelect={() => onChange(toggleValue(filter, facet, option.value))}
                >
                  {facet === 'state' && option.value && <StatusIcon state={option.value} />}
                  {facet === 'type' && <TypeIcon type={option.value} />}
                  {facet === 'assignedTo' && option.value && <PersonAvatar name={option.value} imageUrl={option.imageUrl} />}
                  {/* The name takes the free space, so every count lines up next to the check. */}
                  <span className={cn('min-w-0 flex-1 truncate', !option.value && 'text-muted-foreground')}>{option.label}</span>
                  {option.dates && <span className="ml-3 shrink-0 text-xs text-muted-foreground tabular-nums">{option.dates}</span>}
                  {option.current && <CurrentBadge />}
                  <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {selected.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem value={`${facet}:clear`} onSelect={() => onChange(clearFacet(filter, facet))}>
                    Clear {label.toLowerCase()}
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

interface FilterToggleProps {
  open: boolean
  filter: BacklogFilter
  onOpenChange: (open: boolean) => void
}

// In the Backlog bar: shows or hides the row of filters, and counts the filters in use.
export function BacklogFilterToggle({ open, filter, onOpenChange }: FilterToggleProps) {
  const count = activeFilterCount(filter)
  return (
    <Toggle pressed={open} onPressedChange={onOpenChange} aria-expanded={open} className="text-muted-foreground">
      <ListFilter />
      Filter
      {count > 0 && (
        <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[0.7rem] leading-4 font-medium text-primary-foreground tabular-nums">
          {count}
        </span>
      )}
    </Toggle>
  )
}

// Option A3: a row of filters under the Backlog bar, shown with the Filter button,
// and a line saying what they do. The line stays while filters are in use, even with
// the row hidden, so the backlog is never filtered without saying so.
export function BacklogFilterBar({ tree, types, iterations, filter, open, onChange }: FilterProps & { open: boolean }) {
  const filtering = isFiltering(filter)
  const summary = useMemo(
    () => (filtering ? { matches: filterRows(tree, filter).filter((row) => !row.context).length, total: countItems(tree) } : undefined),
    [tree, filter, filtering],
  )

  return (
    <>
      {open && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
          <InputGroup className="h-7 w-52">
            <InputGroupInput
              autoFocus
              value={filter.keyword}
              placeholder="Filter by keyword"
              aria-label="Filter by keyword or ID"
              onChange={(event) => onChange({ ...filter, keyword: event.target.value })}
            />
            <InputGroupAddon>
              <Search className="size-3.5" />
            </InputGroupAddon>
          </InputGroup>
          {facets.map((facet) => (
            <FacetButton
              key={facet}
              facet={facet}
              tree={tree}
              types={types}
              iterations={iterations}
              filter={filter}
              onChange={onChange}
            />
          ))}
          {filtering && (
            <Button variant="ghost" size="sm" className="ml-auto text-primary hover:text-primary" onClick={() => onChange(emptyFilter)}>
              <X />
              Clear filters
            </Button>
          )}
        </div>
      )}
      {summary && (
        <p role="status" className="shrink-0 border-b border-border bg-primary/5 px-3 py-1.5 text-xs">
          {summary.matches} of {summary.total} items match. Dragging is off while filtering.
          {/* With the row hidden, this is the only way to clear the filters. */}
          {!open && (
            <>
              {' '}
              <button type="button" className="cursor-pointer font-medium text-primary hover:underline" onClick={() => onChange(emptyFilter)}>
                Clear filters
              </button>
            </>
          )}
        </p>
      )}
    </>
  )
}
