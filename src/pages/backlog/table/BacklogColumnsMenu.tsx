import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { pointerOutsideOfPreview } from '@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview'
import { setCustomNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview'
import { attachClosestEdge, extractClosestEdge, type Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { Columns3, GripVertical } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { defaultColumnSettings, moveColumn, orderedColumns, toggleColumn, type Column, type ColumnSettings } from './backlog-columns.ts'

const columnDragKind = 'backlog-column'

interface ColumnDragData {
  kind: typeof columnDragKind
  id: string
}

const isColumnDrag = (data: Record<string | symbol, unknown>) => data.kind === columnDragKind

interface ColumnRowProps {
  column: Column
  checked: boolean
  onToggle: () => void
}

function ColumnRow({ column, checked, onToggle }: ColumnRowProps) {
  const element = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState<Edge | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!element.current) return undefined
    const data: ColumnDragData = { kind: columnDragKind, id: column.id }
    return combine(
      draggable({
        element: element.current,
        getInitialData: () => ({ ...data }),
        // The browser's own image of a row inside the popover also catches the rows around it.
        onGenerateDragPreview: ({ nativeSetDragImage }) =>
          setCustomNativeDragPreview({
            nativeSetDragImage,
            getOffset: pointerOutsideOfPreview({ x: '0.75rem', y: '0.25rem' }),
            render: ({ container }) => {
              const chip = document.createElement('div')
              chip.className = 'rounded-md border bg-popover px-2.5 py-1 text-sm font-medium text-popover-foreground shadow-md'
              chip.textContent = column.label
              container.append(chip)
            },
          }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element: element.current,
        canDrop: ({ source }) => isColumnDrag(source.data) && source.data.id !== column.id,
        getData: ({ input, element }) => attachClosestEdge({ ...data }, { element, input, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    )
  }, [column.id, column.label])

  return (
    <div
      ref={element}
      className={cn('relative flex h-8 cursor-grab items-center gap-2 rounded-md px-1.5 hover:bg-accent', dragging && 'opacity-40')}
    >
      {edge && (
        <span aria-hidden className={cn('absolute inset-x-1 h-0.5 rounded-full bg-primary', edge === 'top' ? '-top-px' : '-bottom-px')} />
      )}
      <GripVertical aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
        <Checkbox checked={checked} onCheckedChange={onToggle} className="cursor-pointer" />
        <span className="truncate">{column.label}</span>
      </label>
    </div>
  )
}

interface BacklogColumnsMenuProps {
  // The columns this team has, so missing fields never show up here (D52).
  columns: Column[]
  settings: ColumnSettings
  // What "Reset to default" gives; the backlog's own columns unless another table says.
  defaults?: ColumnSettings
  onChange: (settings: ColumnSettings) => void
}

// The Columns button at the right of the Backlog bar: tick to show, drag to order.
export function BacklogColumnsMenu({ columns, settings, defaults = defaultColumnSettings, onChange }: BacklogColumnsMenuProps) {
  const drop = useEffectEvent((id: string, targetId: string, edge: Edge) => {
    if (edge === 'top' || edge === 'bottom') onChange(moveColumn(settings, id, targetId, edge))
  })

  useEffect(
    () =>
      monitorForElements({
        canMonitor: ({ source }) => isColumnDrag(source.data),
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0]
          const edge = target && extractClosestEdge(target.data)
          if (target && edge) drop(source.data.id as string, target.data.id as string, edge)
        },
      }),
    [],
  )

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" className="text-muted-foreground" />}
      >
        <Columns3 />
        Columns
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 gap-0 p-1">
        <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">Columns · drag to reorder</p>
        <div className="flex h-8 items-center gap-2 px-1.5 text-muted-foreground">
          <GripVertical aria-hidden className="invisible size-3.5 shrink-0" />
          <Checkbox checked disabled aria-label="Title is always shown" />
          <span className="flex-1">Title</span>
          <span className="text-xs">always shown</span>
        </div>
        {orderedColumns(columns, settings).map((column) => (
          <ColumnRow
            key={column.id}
            column={column}
            checked={settings.shown.includes(column.id)}
            onToggle={() => onChange(toggleColumn(settings, column.id))}
          />
        ))}
        <div className="-mx-1 my-1 h-px bg-border" />
        <Button variant="ghost" size="sm" className="justify-start" onClick={() => onChange(defaults)}>
          Reset to default
        </Button>
      </PopoverContent>
    </Popover>
  )
}
