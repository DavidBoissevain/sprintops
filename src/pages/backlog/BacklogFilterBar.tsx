import { ChevronDown, ListFilter, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import {
  activeFilterCount,
  clearFacet,
  countItems,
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
import type { BacklogNode } from './backlog-tree.ts'
import { StatusIcon, TypeIcon } from './BacklogIcons.tsx'

interface FilterProps {
  tree: BacklogNode[]
  types: string[]
  filter: BacklogFilter
  onChange: (filter: BacklogFilter) => void
}

// One button per field, like the filter bar in Azure DevOps. The list stays open
// while values are picked.
function FacetButton({ facet, tree, types, filter, onChange }: FilterProps & { facet: Facet }) {
  const [open, setOpen] = useState(false)
  const selected = filter.selected[facet] ?? []
  const options = useMemo(() => (open ? facetOptions(tree, facet, types) : []), [open, tree, facet, types])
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
      <PopoverContent align="start" className="w-64 gap-0 p-0">
        <Command>
          <CommandInput placeholder={`Find ${label.toLowerCase()}…`} aria-label={`Find ${label.toLowerCase()}`} />
          <CommandList>
            <CommandEmpty>Nothing found</CommandEmpty>
            <CommandGroup>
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
                  <span className={cn('truncate', !option.value && 'text-muted-foreground')}>{option.label}</span>
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{option.count}</span>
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
    <Toggle size="sm" pressed={open} onPressedChange={onOpenChange} aria-expanded={open} className="text-muted-foreground">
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
export function BacklogFilterBar({ tree, types, filter, open, onChange }: FilterProps & { open: boolean }) {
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
            <FacetButton key={facet} facet={facet} tree={tree} types={types} filter={filter} onChange={onChange} />
          ))}
          {filtering && (
            <Button variant="ghost" size="sm" onClick={() => onChange(emptyFilter)}>
              Clear
            </Button>
          )}
        </div>
      )}
      {summary && (
        <p role="status" className="shrink-0 border-b border-border bg-primary/5 px-3 py-1.5 text-xs">
          {summary.matches} of {summary.total} items match. Parents in grey show where they sit. Dragging is off while filtering.{' '}
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => onChange(emptyFilter)}>
            Clear filters
          </button>
        </p>
      )}
    </>
  )
}
