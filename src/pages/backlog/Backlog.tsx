import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { useEffect, useEffectEvent, useMemo, useState, type CSSProperties, type RefObject } from 'react'
import type { Input } from '@atlaskit/pragmatic-drag-and-drop/types'
import { cn } from '@/lib/utils'
import { gridTemplate, isNumeric, rollups, shownColumns, sidePadding, type Column, type ColumnSettings } from './backlog-columns.ts'
import { filterRows, isFiltering, type BacklogFilter } from './backlog-filter.ts'
import { isItemDrag, locate, resolveMove, type BacklogMove, type DropPosition } from './backlog-move.ts'
import { descendantIds, visibleRows, type BacklogNode } from './backlog-tree.ts'
import { BacklogColumnsMenu } from './BacklogColumnsMenu.tsx'
import { BacklogRow, type RowDropData } from './BacklogRow.tsx'
import { DragChip, type DraggedItem } from './DragChip.tsx'

interface BacklogProps {
  tree: BacklogNode[]
  types: string[]
  effortField: string
  // The columns this team has; `settings` picks and orders them.
  columns: Column[]
  settings: ColumnSettings
  filter: BacklogFilter
  scrollContainer: RefObject<HTMLElement | null>
  onSettingsChange: (settings: ColumnSettings) => void
  onMove: (move: BacklogMove) => void
  onOpen: (item: BacklogNode) => void
}

export function Backlog({
  tree,
  types,
  effortField,
  columns,
  settings,
  filter,
  scrollContainer,
  onSettingsChange,
  onMove,
  onOpen,
}: BacklogProps) {
  const [expanded, setExpanded] = useState(new Set<number>())
  const [dragged, setDragged] = useState<DraggedItem>()
  const filtering = isFiltering(filter)
  const rows = useMemo(() => (filtering ? filterRows(tree, filter) : visibleRows(tree, expanded)), [tree, expanded, filter, filtering])
  const dimmedIds = useMemo(() => new Set(dragged ? [dragged.node.id, ...descendantIds(dragged.node)] : []), [dragged])
  const shown = useMemo(() => shownColumns(columns, settings), [columns, settings])
  const rollupById = useMemo(
    () => (shown.some((column) => column.rollup) ? rollups(tree, effortField) : undefined),
    [shown, tree, effortField],
  )

  function toggle(id: number) {
    setExpanded((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function expand(id: number) {
    setExpanded((current) => new Set(current).add(id))
  }

  const startDrag = useEffectEvent((id: number, input: Input) => {
    const found = locate(tree, id)
    if (found) setDragged({ node: found.node, input })
  })

  const drop = useEffectEvent((id: number, targetId: number, position: DropPosition) => {
    const move = resolveMove(tree, id, targetId, position)
    if (!move) return
    if (position === 'inside') expand(targetId)
    onMove(move)
  })

  useEffect(() => {
    if (!scrollContainer.current) return undefined

    return combine(
      monitorForElements({
        canMonitor: ({ source }) => isItemDrag(source.data),
        onDragStart: ({ source, location }) => startDrag(source.data.id as number, location.current.input),
        onDrop: ({ source, location }) => {
          setDragged(undefined)
          const target = location.current.dropTargets[0]
          if (!target) return
          const { id, position } = target.data as unknown as RowDropData
          drop(source.data.id as number, id, position)
        },
      }),
      autoScrollForElements({ element: scrollContainer.current, canScroll: ({ source }) => isItemDrag(source.data) }),
    )
  }, [scrollContainer])

  return (
    <div
      role="treegrid"
      aria-label="Backlog"
      aria-readonly
      className="min-w-fit"
      style={{ '--backlog-grid': gridTemplate(shown) } as CSSProperties}
    >
      <div role="rowgroup" className="sticky top-0 z-10 bg-background">
        <div
          role="row"
          className="grid h-8 grid-cols-(--backlog-grid) items-center border-b border-border text-xs font-medium text-muted-foreground"
        >
          <div role="columnheader" style={{ paddingLeft: `${sidePadding}rem` }}>
            Title
          </div>
          {shown.map((column) => (
            <div
              key={column.id}
              role="columnheader"
              className={cn('truncate px-2', isNumeric(column) && 'text-right')}
              title={column.label}
            >
              {column.label}
            </div>
          ))}
          <div className="flex justify-center">
            <BacklogColumnsMenu columns={columns} settings={settings} onChange={onSettingsChange} />
          </div>
        </div>
      </div>
      <ul role="rowgroup" className="py-1">
        {rows.map(({ node, depth, context }, index) => (
          <BacklogRow
            key={node.id}
            node={node}
            depth={depth}
            types={types}
            columns={shown}
            rollup={rollupById?.get(node.id)}
            isExpanded={filtering ? (rows[index + 1]?.depth ?? -1) > depth : expanded.has(node.id)}
            isDimmed={dimmedIds.has(node.id)}
            isContext={context ?? false}
            isFiltering={filtering}
            onToggle={toggle}
            onExpand={expand}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {filtering && rows.length === 0 && <p className="px-3 py-6 text-center text-muted-foreground">No items match these filters</p>}
      <DragChip dragged={dragged} />
    </div>
  )
}
