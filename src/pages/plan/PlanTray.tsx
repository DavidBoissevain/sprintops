import { ChevronDown, ExternalLink, Inbox, Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'
import type { BacklogItem, BacklogNode } from '../backlog/backlog-tree.ts'
import { TypeIcon } from '../backlog/BacklogIcons.tsx'
import { planColours, planLooks, type BarLook, type PlanColour } from './plan-colours.ts'
import { ColourMenu } from './PlanBar.tsx'
import { formatSpan, type Span } from './plan-layout.ts'
import { filterGroups, groupKeyOf, wordsOf, type TrayGroup } from './plan-tray.ts'

interface PlanTrayProps {
  ref: Ref<HTMLDivElement>
  // Only the top row shows, as a bar with the button to open the tray again.
  collapsed: boolean
  onToggle: () => void
  groups: TrayGroup[]
  // Where an item sits on the plan, or nothing when it isn't on it.
  spanOf: (node: BacklogNode) => Span | undefined
  // The top portfolio level, such as "Epic".
  topType: string
  // What each [+] makes. Without a type there is no [+].
  newTopType?: string
  newChildType?: string
  onNew: (type: string, parent?: BacklogNode) => void
  // The item made last, in the new-item dialog.
  created?: BacklogItem
  colourOf: (node: BacklogNode) => PlanColour
  look: BarLook
  onColour: (id: number, colour: PlanColour) => void
  // A bar is being dragged over the tray, to take it off the plan.
  over: boolean
  dragging?: number
  onDragStart: (event: PointerEvent, node: BacklogNode) => void
  onOpen: (node: BacklogNode) => void
}

// Epics on the left, the picked Epic's Features still to plan on the right
// (David, 2026-12-16). Drag one onto the plan to give it dates, or drop a bar
// here to clear them and its sprint (D96). The [+] above each side opens the new-item dialog (D92).
// Collapsed, it is a bar that still takes bars dropped on it (D104).
export function PlanTray({
  ref,
  collapsed,
  onToggle,
  groups,
  spanOf,
  topType,
  newTopType,
  newChildType,
  onNew,
  created,
  colourOf,
  look,
  onColour,
  over,
  dragging,
  onDragStart,
  onOpen,
}: PlanTrayProps) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<number>()
  // A new item clears the search, which could hide it, and a new Epic is picked.
  const [seen, setSeen] = useState(created)
  if (created !== seen) {
    setSeen(created)
    if (created) setQuery('')
    if (created && created.type === newTopType) setSelected(created.id)
  }
  const words = wordsOf(query)
  const shown = filterGroups(groups, words)
  const current = shown.find((group) => groupKeyOf(group) === selected) ?? shown[0]
  // The new Epic is at the bottom of the list, once the reloaded backlog has it.
  const createdRow = useRef<HTMLButtonElement>(null)
  const showsCreated = !!created && current?.epic?.id === created.id && selected === created.id
  useEffect(() => {
    if (showsCreated) createdRow.current?.scrollIntoView({ block: 'nearest' })
  }, [showsCreated])
  const chip = (node: BacklogNode) => (
    <TrayChip
      key={node.id}
      node={node}
      words={words}
      colour={colourOf(node)}
      look={look}
      dragging={dragging === node.id}
      onDragStart={onDragStart}
      onOpen={onOpen}
      onColour={onColour}
    />
  )
  const fade = cn('transition-opacity duration-200 motion-reduce:transition-none', collapsed && 'opacity-0')

  return (
    <div
      ref={ref}
      className={cn(
        'flex h-full flex-col gap-2 overflow-hidden bg-muted/30 px-3 transition-[background-color,padding] duration-200 motion-reduce:transition-none',
        collapsed ? 'py-1' : 'py-2.5',
        over && 'bg-primary/10',
      )}
    >
      <div className="flex h-7 shrink-0 items-center gap-3">
        <button
          type="button"
          aria-label={collapsed ? 'Expand tray' : 'Collapse tray'}
          title={collapsed ? 'Expand tray' : 'Collapse tray'}
          onClick={onToggle}
          className="-ml-1 flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronDown className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', collapsed && 'rotate-180')} />
        </button>
        {over && (
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Inbox className="size-3.5" />
            Drop to remove from the plan
          </span>
        )}
        <label inert={collapsed} className={cn('relative ml-auto', fade)}>
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find"
            aria-label={`Find among the ${topType}s and Features`}
            className="h-7 w-52 rounded-md border bg-background pr-2 pl-7 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </label>
      </div>
      <div inert={collapsed} className={cn('grid min-h-0 flex-1 grid-cols-[17rem_1fr] overflow-hidden rounded-lg border bg-background', fade)}>
        <div className="flex min-h-0 min-w-0 flex-col border-r">
          <PaneHeader label={`${topType}s`} add={newTopType && `New ${newTopType}`} onAdd={() => newTopType && onNew(newTopType)} />
          {!current && <span className="p-3 text-xs text-muted-foreground">{groups.length === 0 ? `No ${topType}s yet.` : 'Nothing matches.'}</span>}
          <div role="listbox" aria-label={`${topType}s`} className="min-h-0 flex-1 overflow-auto p-1">
            {shown.map((group) => {
              const key = groupKeyOf(group)
              const span = group.epic && spanOf(group.epic)
              return (
                <button
                  key={key}
                  ref={key === created?.id ? createdRow : undefined}
                  type="button"
                  role="option"
                  aria-selected={group === current}
                  title={span ? `On the plan · ${formatSpan(span)}` : undefined}
                  onClick={() => setSelected(key)}
                  className={cn(
                    'flex h-8 w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-left text-[0.8125rem] hover:bg-muted',
                    group === current && 'bg-primary/10 hover:bg-primary/10',
                  )}
                >
                  {group.epic && <TypeIcon type={group.epic.type} />}
                  <span className={cn('truncate font-medium', (span || !group.epic) && 'text-muted-foreground')}>
                    {group.epic ? <Highlight text={group.epic.title} words={words} /> : `No ${topType}`}
                  </span>
                  {group.open.length > 0 && (
                    <span className="ml-auto shrink-0 rounded-full bg-muted px-1.5 text-[0.6875rem] leading-4 font-semibold text-muted-foreground tabular-nums">
                      {group.open.length}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <PaneHeader
            label={current?.plannedCount ? `Features to plan · ${current.plannedCount} already on the plan` : 'Features to plan'}
            add={current && newChildType && `New ${newChildType}`}
            under={current?.epic?.title}
            onAdd={() => newChildType && onNew(newChildType, current?.epic)}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto p-3">
            {groups.length === 0 && (
              <span className="text-xs text-muted-foreground">Nothing to plan yet.{newTopType && ` Start with a new ${newTopType}.`}</span>
            )}
            {current?.epic && <EpicLine epic={current.epic} span={spanOf(current.epic)} chip={chip} />}
            {current &&
              (current.open.length > 0 ? (
                <div className="flex flex-wrap content-start gap-1.5">{current.open.map(chip)}</div>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {current.plannedCount > 0 ? 'Every Feature is on the plan.' : `This ${topType} has no Features.`}
                </span>
              ))}
          </div>
        </div>
      </div>
    </div>
  )
}

interface PaneHeaderProps {
  label: string
  // What the [+] says, such as "New Epic". Left out, there is no [+].
  add?: string
  // The item the new one goes below.
  under?: string
  onAdd: () => void
}

// Stays in place above each side of the tray while its list scrolls.
function PaneHeader({ label, add, under, onAdd }: PaneHeaderProps) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 border-b pr-1 pl-3">
      <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{label}</span>
      {add && (
        <button
          type="button"
          aria-label={under ? `${add} under ${under}` : add}
          title={add}
          onClick={onAdd}
          className="ml-auto flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus className="size-4" />
        </button>
      )}
    </div>
  )
}

// The picked Epic: a chip to drag while it is off the plan, else its dates.
function EpicLine({ epic, span, chip }: { epic: BacklogNode; span?: Span; chip: (node: BacklogNode) => ReactNode }) {
  if (!span) return <div className="flex">{chip(epic)}</div>
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <TypeIcon type={epic.type} />
      On the plan · {formatSpan(span)}
    </span>
  )
}

interface TrayChipProps {
  node: BacklogNode
  words: string[]
  colour: PlanColour
  look: BarLook
  dragging: boolean
  onDragStart: (event: PointerEvent, node: BacklogNode) => void
  onOpen: (node: BacklogNode) => void
  onColour: (id: number, colour: PlanColour) => void
}

function TrayChip({ node, words, colour, look, dragging, onDragStart, onOpen, onColour }: TrayChipProps) {
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <button
            type="button"
            title={`${node.title}\nDrag onto the plan, click to open, or right-click to pick a colour`}
            onPointerDown={(event) => onDragStart(event, node)}
            onClick={(event) => event.detail === 0 && onOpen(node)}
            className={cn(
              'relative flex h-8 max-w-72 cursor-grab touch-none items-center gap-1.5 pr-2.5 pl-3 text-[0.8125rem] font-medium transition-shadow select-none',
              planLooks[look].card,
              planColours[colour].plan,
              dragging && 'opacity-40',
            )}
          />
        }
      >
        <TypeIcon type={node.type} className={planLooks[look].icon} />
        <span className="truncate">
          <Highlight text={node.title} words={words} />
        </span>
      </ContextMenuTrigger>
      {/* React events bubble out of the portal to the chip, which would drag it. */}
      <ContextMenuContent className="w-52" onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <ContextMenuItem className="cursor-pointer" onClick={() => onOpen(node)}>
          <ExternalLink />
          Open
        </ContextMenuItem>
        <ColourMenu colour={colour} onColour={(next) => onColour(node.id, next)} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

// The search words marked in a title.
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return text
  const pattern = new RegExp(`(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(pattern).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="rounded-xs bg-primary/20 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}
