import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview'
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { ChevronRight, Plus } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { sidePadding, type Column, type Rollup } from './backlog-columns.ts'
import { dropKind, isItemDrag, itemDragData, itemDragKind, type DragRow, type DropPosition, type ItemDragData, type LevelOf } from '../move/backlog-move.ts'
import { hasModifier, selectMode, type SelectMode } from '../../../lib/row-selection.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { BacklogCell } from './BacklogCell.tsx'
import { TypeIcon } from '../BacklogIcons.tsx'

const indentPerLevel = 1.25
const openDelay = 600

export interface RowDropData {
  id: number
  position: DropPosition
}

interface BacklogRowProps {
  node: BacklogNode
  depth: number
  levelOf: LevelOf
  columns: Column[]
  rollup?: Rollup
  isExpanded: boolean
  isDimmed: boolean
  isSelected: boolean
  // Shown only because a descendant matches the filter.
  isContext: boolean
  // While filtering, rows don't drag or toggle (D49), and `isExpanded` says
  // whether the row has visible children.
  isFiltering: boolean
  // False while rows can't be moved, such as with the sprint list's Person filter on.
  canDrag: boolean
  // A heading row that only groups the rows under it, such as the sprint list's
  // Unparented: it doesn't select, open, drag or take drops.
  isGroup?: boolean
  // Takes no drop above or below it (see `DragRow.fixed`).
  isFixed?: boolean
  onToggle: (id: number) => void
  onExpand: (id: number) => void
  onSelect: (id: number, mode: SelectMode) => void
  // A right-click, before the menu opens.
  onContextSelect: (id: number) => void
  onOpen: (item: BacklogNode) => void
  // The type a new child of this row gets, or undefined when it can't have children.
  childType?: string
  onAdd: (parent: BacklogNode, type: string) => void
  // The rows a drag from this row would move, or undefined when the selection can't be dragged.
  dragRows: (id: number) => DragRow[] | undefined
}

export function BacklogRow({
  node,
  depth,
  levelOf,
  columns,
  rollup,
  isExpanded,
  isDimmed,
  isSelected,
  isContext,
  isFiltering,
  canDrag,
  isGroup = false,
  isFixed = false,
  onToggle,
  onExpand,
  onSelect,
  onContextSelect,
  onOpen,
  childType,
  onAdd,
  dragRows,
}: BacklogRowProps) {
  const element = useRef<HTMLLIElement>(null)
  const [position, setPosition] = useState<DropPosition>()

  const { id, type, parent, title } = node
  const hasChildren = isFiltering ? isExpanded : node.children.length > 0
  const inset = `${sidePadding + depth * indentPerLevel}rem`
  const expandOnHover = useEffectEvent(() => onExpand(id))
  // Read when a drag starts, so a change of selection doesn't set the row up again.
  const draggedRows = useEffectEvent(() => dragRows(id))

  useEffect(() => {
    if (!element.current) return undefined
    const row: DragRow = { id, type, parent, depth, fixed: isFixed }
    const movable = canDrag && !isFiltering && !isGroup
    const accepts = (data: Record<string | symbol, unknown>) => movable && isItemDrag(data) && dropKind(itemDragData(data).rows, row, levelOf) !== undefined
    let openTimer: ReturnType<typeof setTimeout> | undefined

    return combine(
      draggable({
        element: element.current,
        canDrag: () => movable && draggedRows() !== undefined,
        getInitialData: () => {
          const data: ItemDragData = { kind: itemDragKind, id, rows: draggedRows() ?? [] }
          return { ...data }
        },
        onGenerateDragPreview: ({ nativeSetDragImage }) => disableNativeDragPreview({ nativeSetDragImage }),
      }),
      dropTargetForElements({
        element: element.current,
        canDrop: ({ source }) => accepts(source.data),
        getData: ({ source, input, element }) => {
          if (dropKind(itemDragData(source.data).rows, row, levelOf) === 'inside') return { id, position: 'inside' }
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
  }, [id, type, parent, depth, levelOf, isExpanded, hasChildren, isFiltering, canDrag, isGroup, isFixed])

  return (
    <li
      ref={element}
      role="row"
      aria-level={depth + 1}
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-selected={isGroup ? undefined : isSelected}
      data-group={isGroup || undefined}
      className={cn(
        'group relative grid h-8.5 cursor-default grid-cols-(--backlog-grid) items-center',
        // Hover is lighter than selection; a selected row keeps its colour under the pointer.
        isSelected ? 'bg-accent' : 'hover:bg-accent/50',
        isDimmed && 'opacity-50',
        isContext && 'text-muted-foreground [&_svg]:opacity-60',
        position === 'inside' && 'bg-accent ring-1 ring-primary ring-inset',
      )}
      // Without this, Shift+click would also select text between the two rows.
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onClick={(event) => !isGroup && onSelect(id, selectMode(event))}
      onContextMenu={() => !isGroup && onContextSelect(id)}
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
            onClick={(event) => {
              event.stopPropagation()
              onToggle(id)
            }}
          >
            <ChevronRight className={cn('size-4.5', isExpanded && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-7 shrink-0" />
        )}
        {isGroup ? (
          <span className="min-w-0 flex-1 truncate font-medium text-muted-foreground">{title}</span>
        ) : (
          <>
            <TypeIcon type={type} />
            {/* Only the text opens the item: the rest of the row drags and selects.
                With Shift or Ctrl held, the text selects too. */}
            <span className="flex min-w-0 flex-1">
              <button
                type="button"
                className={cn(
                  '-mx-1 -my-px min-w-0 truncate rounded-md px-1 py-px text-left ring-inset transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  depth === 0 && 'font-medium',
                )}
                onClick={(event) => {
                  if (hasModifier(event)) return
                  event.stopPropagation()
                  onOpen(node)
                }}
              >
                {title}
              </button>
            </span>
            {/* At the right edge of the Title column, so it sits in the same place on every row. */}
            {childType && (
              <button
                type="button"
                aria-label={`Add ${childType} under ${title}`}
                title={`Add ${childType}`}
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  isSelected && 'opacity-100',
                )}
                onClick={(event) => {
                  event.stopPropagation()
                  onAdd(node, childType)
                }}
              >
                <Plus className="size-4" />
              </button>
            )}
          </>
        )}
      </div>
      {columns.map((column) => (
        <div key={column.id} role="gridcell" className="min-w-0 px-2">
          {!isGroup && <BacklogCell node={node} column={column} rollup={rollup} />}
        </div>
      ))}
      <span aria-hidden />
    </li>
  )
}
