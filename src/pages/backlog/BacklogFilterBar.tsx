import { ChevronDown, Search } from 'lucide-react'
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
import { cn } from '@/lib/utils'
import {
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

// Option A3: a row of filters under the Backlog bar, and a line saying what they do.
export function BacklogFilterBar({ tree, types, filter, onChange }: FilterProps) {
  const filtering = isFiltering(filter)
  const summary = useMemo(
    () => (filtering ? { matches: filterRows(tree, filter).filter((row) => !row.context).length, total: countItems(tree) } : undefined),
    [tree, filter, filtering],
  )

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
        <InputGroup className="h-7 w-52">
          <InputGroupInput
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
