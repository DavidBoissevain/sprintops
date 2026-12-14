import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview'
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { ChevronRight } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { sidePadding, type Column, type Rollup } from './backlog-columns.ts'
import { dropKind, isItemDrag, itemDragKind, type DragRow, type DropPosition } from './backlog-move.ts'
import type { BacklogNode } from './backlog-tree.ts'
import { BacklogCell } from './BacklogCell.tsx'
import { TypeIcon } from './BacklogIcons.tsx'

const indentPerLevel = 1.25
const openDelay = 600

export interface RowDropData {
  id: number
  position: DropPosition
}

interface BacklogRowProps {
  node: BacklogNode
  depth: number
  types: string[]
  columns: Column[]
  rollup?: Rollup
  isExpanded: boolean
  isDimmed: boolean
  // Shown only because a descendant matches the filter.
  isContext: boolean
  // While filtering, rows don't drag or toggle (D49), and `isExpanded` says
  // whether the row has visible children.
  isFiltering: boolean
  onToggle: (id: number) => void
  onExpand: (id: number) => void
  onOpen: (item: BacklogNode) => void
}

export function BacklogRow({
  node,
  depth,
  types,
  columns,
  rollup,
  isExpanded,
  isDimmed,
  isContext,
  isFiltering,
  onToggle,
  onExpand,
  onOpen,
}: BacklogRowProps) {
  const element = useRef<HTMLLIElement>(null)
  const [position, setPosition] = useState<DropPosition>()

  const { id, type, parent, title } = node
  const hasChildren = isFiltering ? isExpanded : node.children.length > 0
  const inset = `${sidePadding + depth * indentPerLevel}rem`
  const expandOnHover = useEffectEvent(() => onExpand(id))

  useEffect(() => {
    if (!element.current) return undefined
    const row: DragRow = { id, type, parent, depth }
    const accepts = (data: Record<string | symbol, unknown>) =>
      !isFiltering && isItemDrag(data) && dropKind(data as unknown as DragRow, row, types) !== undefined
    let openTimer: ReturnType<typeof setTimeout> | undefined

    return combine(
      draggable({
        element: element.current,
        canDrag: () => !isFiltering,
        getInitialData: () => ({ kind: itemDragKind, ...row }),
        onGenerateDragPreview: ({ nativeSetDragImage }) => disableNativeDragPreview({ nativeSetDragImage }),
      }),
      dropTargetForElements({
        element: element.current,
        canDrop: ({ source }) => accepts(source.data),
        getData: ({ source, input, element }) => {
          if (dropKind(source.data as unknown as DragRow, row, types) === 'inside') return { id, position: 'inside' }
          // "Below" an open row would land between it and its own children.
          const allowedEdges = isExpanded && hasChildren ? (['top'] as const) : (['top', 'bottom'] as const)
          const edge = extractClosestEdge(attachClosestEdge({}, { element, input, allowedEdges: [...allowedEdges] }))
          return { id, position: edge === 'top' ? 'above' : 'below' }
        },
        onDragEnter: ({ self }) => {
          if (self.data.position === 'inside' && hasChildren && !isExpanded) {
            openTimer = setTimeout(expandOnHover, openDelay)
          }
        },
        onDrag: ({ self }) => setPosition((self.data as unknown as RowDropData).position),
        onDragLeave: () => {
          clearTimeout(openTimer)
          setPosition(undefined)
        },
        onDrop: () => {
          clearTimeout(openTimer)
          setPosition(undefined)
        },
      }),
      () => clearTimeout(openTimer),
    )
  }, [id, type, parent, depth, types, isExpanded, hasChildren, isFiltering])

  return (
    <li
      ref={element}
      role="row"
      aria-level={depth + 1}
      aria-expanded={hasChildren ? isExpanded : undefined}
      className={cn(
        'relative grid h-8.5 cursor-default grid-cols-(--backlog-grid) items-center hover:bg-accent',
        isDimmed && 'opacity-50',
        isContext && 'text-muted-foreground [&_svg]:opacity-60',
        position === 'inside' && 'bg-accent ring-1 ring-primary ring-inset',
      )}
    >
      {(position === 'above' || position === 'below') && (
        <span
          aria-hidden
          className={cn('absolute h-0.5 rounded-full bg-primary', position === 'above' ? '-top-px' : '-bottom-px')}
          style={{ left: inset, right: `${sidePadding}rem` }}
        />
      )}
      <div role="gridcell" className="flex min-w-0 items-center gap-2 pr-2" style={{ paddingLeft: inset }}>
        {hasChildren ? (
          <button
            type="button"
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${title}`}
            disabled={isFiltering}
            className="flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground not-disabled:hover:bg-foreground/10 not-disabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            onClick={() => onToggle(id)}
          >
            <ChevronRight className={cn('size-4.5', isExpanded && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-7 shrink-0" />
        )}
        <TypeIcon type={type} />
        {/* Only the text opens the item: the rest of the row stays a drag area. */}
        <span className="flex min-w-0 flex-1">
          <button
            type="button"
            className={cn(
              '-mx-1 -my-px min-w-0 truncate rounded-md px-1 py-px text-left ring-inset transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              depth === 0 && 'font-medium',
            )}
            onClick={() => onOpen(node)}
          >
            {title}
          </button>
        </span>
      </div>
      {columns.map((column) => (
        <div key={column.id} role="gridcell" className="min-w-0 px-2">
          <BacklogCell node={node} column={column} rollup={rollup} />
        </div>
      ))}
      <span aria-hidden />
    </li>
  )
}
