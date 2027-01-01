import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { use, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type RefObject } from 'react'
import type { Input } from '@atlaskit/pragmatic-drag-and-drop/types'
import {
  gridTemplate,
  resetColumnWidth,
  resizeColumn,
  rollups,
  shownColumns,
  sidePadding,
  titleId,
  type Column,
  type ColumnSettings,
} from './table/backlog-columns.ts'
import { filterRows, isFiltering, type BacklogFilter } from './filter/backlog-filter.ts'
import { isItemDrag, itemDragData, locate, resolveMove, type BacklogMove, type DropPosition, type ItemDragData, type LevelOf } from './move/backlog-move.ts'
import { contextSelection, emptySelection, keepVisible, selectRow, type SelectMode } from '../../lib/row-selection.ts'
import { dragSelection } from './table/backlog-selection.ts'
import { descendantIds, visibleRows, type BacklogNode } from './backlog-tree.ts'
import { StateCategoriesContext } from './state-categories.ts'
import type { ItemChange } from './edit/bulk-edits.ts'
import { BacklogContextMenu } from './edit/BacklogContextMenu.tsx'
import { BacklogRow, type RowDropData } from './table/BacklogRow.tsx'
import { ColumnResizeHandle } from './table/ColumnResizeHandle.tsx'
import { DeleteDialog } from './delete/DeleteDialog.tsx'
import type { DeletedItem } from './delete/delete-items.ts'
import { DragChip, type DraggedItem } from './move/DragChip.tsx'
import { isBacklogKey } from './undo/undo.ts'

interface BacklogProps {
  tree: BacklogNode[]
  // Each type's level, which says what can be dropped where. Keep it stable: rows set up their drag with it.
  levelOf: LevelOf
  // Each type to the type a new child of it gets (D63).
  childTypes: Record<string, string>
  effortField: string
  // The columns this team has; `settings` picks and orders them.
  columns: Column[]
  settings: ColumnSettings
  filter: BacklogFilter
  scrollContainer: RefObject<HTMLElement | null>
  // For the right-click menu's states and sprints, and the delete dialog's child count.
  client: ComponentProps<typeof BacklogContextMenu>['client'] & ComponentProps<typeof DeleteDialog>['client']
  onSettingsChange: (settings: ColumnSettings) => void
  onMove: (move: BacklogMove) => void
  onEdit: (changes: ItemChange[]) => void
  onDelete: (items: DeletedItem[]) => void
  onOpen: (item: BacklogNode) => void
  // Opens the dialog for a new child of `parent`.
  onAdd: (parent: BacklogNode, type: string) => void
  // The rest is for other tables built on this one, such as the sprint list.
  ariaLabel?: string
  // The open rows, when the table's owner keeps them; otherwise the table does, all closed at first.
  expanded?: ReadonlySet<number>
  onExpandedChange?: (expanded: Set<number>) => void
  // Rows don't drag, such as while the sprint list's Person filter hides some.
  dragDisabled?: boolean
  // A heading row that only groups the rows under it (see `BacklogRow.isGroup`).
  groupId?: number
  // The field and name the right-click menu edits as effort for these rows, or
  // nothing to leave it out. Defaults to the Effort column.
  effortFor?: (selected: BacklogNode[]) => { field: string; label: string } | undefined
}

export function Backlog({
  tree,
  levelOf,
  childTypes,
  effortField,
  columns,
  settings,
  filter,
  scrollContainer,
  client,
  onSettingsChange,
  onMove,
  onEdit,
  onDelete,
  onOpen,
  onAdd,
  ariaLabel = 'Backlog',
  expanded: keptExpanded,
  onExpandedChange,
  dragDisabled = false,
  groupId,
  effortFor,
}: BacklogProps) {
  const [ownExpanded, setOwnExpanded] = useState<ReadonlySet<number>>(new Set<number>())
  const expanded = keptExpanded ?? ownExpanded
  const setExpanded = (change: (current: ReadonlySet<number>) => Set<number>) => {
    if (onExpandedChange) onExpandedChange(change(expanded))
    else setOwnExpanded(change)
  }
  const [dragged, setDragged] = useState<DraggedItem>()
  // The rows the delete dialog asks about, kept while it is open.
  const [deleting, setDeleting] = useState<BacklogNode[]>()
  const grid = useRef<HTMLDivElement>(null)
  const filtering = isFiltering(filter)
  const rows = useMemo(() => (filtering ? filterRows(tree, filter) : visibleRows(tree, expanded)), [tree, expanded, filter, filtering])
  const visibleIds = useMemo(() => rows.flatMap(({ node }) => (node.id === groupId ? [] : [node.id])), [rows, groupId])
  // The group's rows have no parent in common to be ordered under.
  const fixedIds = useMemo(() => new Set(tree.find((node) => node.id === groupId)?.children.map((node) => node.id)), [tree, groupId])
  const [selection, setSelection] = useState(emptySelection<number>)
  const [selectionRows, setSelectionRows] = useState(visibleIds)
  // Adjusted while rendering, not in an effect, so a hidden row never shows as selected.
  if (selectionRows !== visibleIds) {
    setSelectionRows(visibleIds)
    setSelection(keepVisible(selection, visibleIds))
  }
  const selectedNodes = useMemo(() => rows.flatMap(({ node }) => (selection.ids.has(node.id) ? [node] : [])), [rows, selection])
  const effortLabel = columns.find((column) => column.id === 'effort')?.label
  const effort = effortFor ? effortFor(selectedNodes) : effortLabel ? { field: effortField, label: effortLabel } : undefined
  const dimmedIds = useMemo(() => new Set(dragged?.nodes.flatMap((node) => [node.id, ...descendantIds(node)])), [dragged])
  const shown = useMemo(() => shownColumns(columns, settings), [columns, settings])
  const categories = use(StateCategoriesContext)
  const rollupById = useMemo(() => {
    if (!shown.some((column) => column.rollup)) return undefined
    return rollups(tree, shown.flatMap((column) => (column.rollup === 'sum' ? [column.field] : [])), categories)
  }, [shown, tree, categories])

  const titleWidth = settings.widths[titleId]

  // Sets the grid directly while dragging, because re-rendering every row on
  // every pointer move would make the drag lag. The saved settings take over on release.
  function previewWidth(id: string, width: number) {
    if (!grid.current) return
    const columns = shown.map((column) => (column.id === id ? { ...column, width } : column))
    grid.current.style.setProperty('--backlog-grid', gridTemplate(columns, id === titleId ? width : titleWidth))
    grid.current.toggleAttribute('data-column-resizing', true)
  }

  function commitWidth(id: string, width: number) {
    grid.current?.removeAttribute('data-column-resizing')
    onSettingsChange(resizeColumn(settings, id, width))
  }

  function resizeHandle(id: string, label: string, width?: number) {
    return (
      <ColumnResizeHandle
        id={id}
        label={label}
        width={width}
        onPreview={(next) => previewWidth(id, next)}
        onCommit={(next) => commitWidth(id, next)}
        onReset={() => onSettingsChange(resetColumnWidth(settings, id))}
      />
    )
  }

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

  // The parent opens, so the new item shows once it is made.
  function add(parent: BacklogNode, type: string) {
    expand(parent.id)
    onAdd(parent, type)
  }

  function select(id: number, mode: SelectMode) {
    setSelection((current) => selectRow(current, visibleIds, id, mode))
  }

  function selectForMenu(id: number) {
    setSelection((current) => contextSelection(current, id))
  }

  const dragRows = (id: number) => dragSelection(rows, levelOf, selection, id)

  // Grabbing a row outside the selection selects just that row, which is the one that moves.
  const startDrag = useEffectEvent(({ id, rows: moving }: ItemDragData, input: Input) => {
    if (!selection.ids.has(id)) select(id, 'only')
    const nodes = moving.flatMap((row) => locate(tree, row.id)?.node ?? [])
    if (nodes.length > 0) setDragged({ nodes, input })
  })

  const drop = useEffectEvent((ids: number[], targetId: number, position: DropPosition) => {
    const move = resolveMove(tree, ids, targetId, position, levelOf)
    if (!move) return
    if (position === 'inside') expand(targetId)
    onMove(move)
  })

  // The Delete key, or Backspace as on a Mac, asks to delete the selected rows (D61).
  const deleteKey = useEffectEvent((event: KeyboardEvent) => {
    if ((event.key !== 'Delete' && event.key !== 'Backspace') || event.repeat || !isBacklogKey(event) || selectedNodes.length === 0) return
    event.preventDefault()
    setDeleting(selectedNodes)
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => deleteKey(event)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!scrollContainer.current) return undefined

    return combine(
      monitorForElements({
        canMonitor: ({ source }) => isItemDrag(source.data),
        onDragStart: ({ source, location }) => startDrag(itemDragData(source.data), location.current.input),
        onDrop: ({ source, location }) => {
          setDragged(undefined)
          const target = location.current.dropTargets[0]
          if (!target) return
          const { id, position } = target.data as unknown as RowDropData
          drop(itemDragData(source.data).rows.map((row) => row.id), id, position)
        },
      }),
      autoScrollForElements({ element: scrollContainer.current, canScroll: ({ source }) => isItemDrag(source.data) }),
    )
  }, [scrollContainer])

  return (
    <div
      ref={grid}
      role="treegrid"
      aria-label={ariaLabel}
      aria-readonly
      aria-multiselectable
      className="min-w-fit data-column-resizing:cursor-col-resize data-column-resizing:select-none"
      style={{ '--backlog-grid': gridTemplate(shown, titleWidth) } as CSSProperties}
    >
      <div role="rowgroup" className="sticky top-0 z-10 bg-background">
        <div
          role="row"
          className="grid h-8 grid-cols-(--backlog-grid) items-center border-b border-border text-xs font-medium text-muted-foreground"
        >
          <div role="columnheader" className="relative flex h-full min-w-0 items-center pr-2" style={{ paddingLeft: `${sidePadding}rem` }}>
            <span className="truncate">Title</span>
            {resizeHandle(titleId, 'Title', titleWidth)}
          </div>
          {shown.map((column) => (
            <div
              key={column.id}
              role="columnheader"
              className="relative flex h-full min-w-0 items-center px-2"
              title={column.label}
            >
              <span className="truncate">{column.label}</span>
              {resizeHandle(column.id, column.label, settings.widths[column.id])}
            </div>
          ))}
        </div>
      </div>
      <BacklogContextMenu
        selected={selectedNodes}
        tree={tree}
        effortField={effort?.field ?? effortField}
        effortLabel={effort?.label}
        client={client}
        onEdit={onEdit}
        onDelete={() => setDeleting(selectedNodes)}
        childTypes={childTypes}
        onAdd={add}
      >
        <ul role="rowgroup" className="py-1">
          {rows.map(({ node, depth, context }, index) => (
            <BacklogRow
              key={node.id}
              node={node}
              depth={depth}
              levelOf={levelOf}
              columns={shown}
              rollup={rollupById?.get(node.id)}
              isExpanded={filtering ? (rows[index + 1]?.depth ?? -1) > depth : expanded.has(node.id)}
              isDimmed={dimmedIds.has(node.id)}
              isSelected={selection.ids.has(node.id)}
              isContext={context ?? false}
              isFiltering={filtering}
              canDrag={!dragDisabled}
              isGroup={node.id === groupId}
              isFixed={fixedIds.has(node.id)}
              onToggle={toggle}
              onExpand={expand}
              onSelect={select}
              onContextSelect={selectForMenu}
              onOpen={onOpen}
              childType={childTypes[node.type]}
              onAdd={add}
              dragRows={dragRows}
            />
          ))}
        </ul>
      </BacklogContextMenu>
      {filtering && rows.length === 0 && <p className="px-3 py-6 text-center text-muted-foreground">No items match these filters</p>}
      <DragChip dragged={dragged} />
      {deleting && <DeleteDialog selected={deleting} client={client} onDelete={onDelete} onClose={() => setDeleting(undefined)} />}
    </div>
  )
}
