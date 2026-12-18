import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { TypeIcon, TypeStripe } from '../backlog/BacklogIcons.tsx'
import { AssigneePicker, NobodyAvatar, StatePicker, type CardEditing } from './CardPickers.tsx'
import { HoursField } from './HoursField.tsx'
import { liftCard } from './lifted-card.ts'
import {
  canDropInCell,
  canDropOnCard,
  doneCount,
  isCardDrop,
  isTaskDrag,
  remainingWorkField,
  taskDragData,
  taskDragKind,
  taskPlace,
  type Board,
  type BoardItem,
  type BoardTask,
  type CardDropData,
  type CardEdge,
  type CellDropData,
  type Row,
  type TaskDragData,
  type TaskPlace,
} from './taskboard-logic.ts'

interface TaskboardBoardProps {
  board: Board
  rows: Row[]
  closed: Set<string>
  onToggle: (key: string) => void
  // Opens the item dialog.
  onOpen: (item: BoardItem) => void
  editing: CardEditing
  // Puts a task in another column of its row, or above or below another card of it, after a drag.
  onMove: (task: BoardTask, column: string, place?: TaskPlace) => void
  // Makes a task under the item; settles once the board has reloaded with it.
  onCreateTask: (item: BoardItem, title: string) => Promise<unknown>
  // The board's scroll area, which scrolls while a card is dragged near its edge.
  scrollContainer: RefObject<HTMLElement | null>
}

const rowHeadWidth = '13rem'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

const rowTitle = (row: Row) => (row.kind === 'item' ? (row.item?.title ?? '') : 'Unparented')

// Shown only while the card is hovered or has the focus, for a value that is empty.
const onHover = 'opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 focus-visible:opacity-100'

// The title opens the item dialog, with the hover of the backlog's and sprints' titles.
function Title({ title, className, onOpen }: { title: string; className?: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        '-mx-1 -my-px cursor-pointer self-start rounded-md px-1 py-px text-left leading-snug ring-inset transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        className,
      )}
    >
      {title}
    </button>
  )
}

// Option A of design/taskboard-row-options-2.html: a square card with a straight
// stripe in the type's colour (TypeStripe) over its left border.
const card = 'relative rounded-sm border border-input bg-background shadow-sm'

const unassigned = (className?: string): ReactNode => (
  <span className={cn('flex items-center gap-1.5', className)}>
    <NobodyAvatar />
    Unassigned
  </span>
)

interface TaskCardProps {
  task: BoardTask
  rowKey: string
  // The ids of the cards in its cell, top to bottom.
  cellIds: number[]
  onOpen: () => void
  editing: CardEditing
}

// A task as a card: type, id and state, title, then assignee and remaining hours.
// It drags to another column of its row, or above or below another card of it, where
// a line shows where it goes. A solid copy of it follows the pointer; the card itself
// stays faded in its place until the drop.
function TaskCard({ task, rowKey, cellIds, onOpen, editing }: TaskCardProps) {
  const element = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const [edge, setEdge] = useState<CardEdge>()
  // Read during the drag, so a reload of the board doesn't set the card up again.
  const changesPlace = useEffectEvent((draggedId: number, at: CardEdge) => taskPlace(cellIds, draggedId, task.id, at) !== undefined)

  useEffect(() => {
    const card = element.current
    if (!card) return undefined
    const target: Omit<CardDropData, 'edge'> = { rowKey, column: task.column, id: task.id }
    let lifted: ReturnType<typeof liftCard> | undefined
    const drop = () => {
      lifted?.remove()
      lifted = undefined
    }
    return combine(
      draggable({
        element: card,
        // Not while the hours are being typed, so selecting text in the box doesn't drag.
        canDrag: () => !card.querySelector('input'),
        getInitialData: () => {
          const data: TaskDragData = { kind: taskDragKind, id: task.id, rowKey, column: task.column }
          return { ...data }
        },
        onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
          disableNativeDragPreview({ nativeSetDragImage })
          lifted = liftCard(card, location.current.input)
        },
        onDragStart: () => setDragging(true),
        onDrag: ({ location }) => lifted?.moveTo(location.current.input),
        onDrop: () => {
          drop()
          setDragging(false)
        },
      }),
      dropTargetForElements({
        element: card,
        canDrop: ({ source }) => isTaskDrag(source.data) && canDropOnCard(taskDragData(source.data), target),
        getData: ({ input, element: self }) => {
          const closest = extractClosestEdge(attachClosestEdge({}, { element: self, input, allowedEdges: ['top', 'bottom'] }))
          const data: CardDropData = { ...target, edge: closest === 'bottom' ? 'bottom' : 'top' }
          return { ...data }
        },
        onDrag: ({ self, source }) => {
          const at = (self.data as unknown as CardDropData).edge
          setEdge(changesPlace(taskDragData(source.data).id, at) ? at : undefined)
        },
        onDragLeave: () => setEdge(undefined),
        onDrop: () => setEdge(undefined),
      }),
      drop,
    )
  }, [task.id, task.column, rowKey])

  return (
    <div ref={element} className={cn(card, 'group/card flex cursor-grab flex-col gap-1.5 py-2 pr-2.5 pl-3', dragging && 'opacity-40')}>
      {/* Centred in the gap between two cards, with a small circle at its left end. */}
      {edge && (
        <span aria-hidden className={cn('pointer-events-none absolute inset-x-0 h-0.5 rounded-full bg-primary', edge === 'top' ? '-top-1' : '-bottom-1')}>
          <span className="absolute top-1/2 -left-2 size-2 -translate-y-1/2 rounded-full border-2 border-primary bg-background" />
        </span>
      )}
      <TypeStripe type={task.type} />
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <TypeIcon type={task.type} />
        <span className="tabular-nums">{task.id}</span>
        <span className="ml-auto">
          <StatePicker item={task} editing={editing} iconOnly />
        </span>
      </span>
      <Title title={task.title} onOpen={onOpen} />
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <AssigneePicker item={task} editing={editing} unassigned={unassigned()} />
        <HoursField
          value={task.remaining}
          label="Remaining work"
          // Empty, a faint "–h" shows on hover so it can be filled in.
          shown={(value) => (value === undefined ? '–h' : `${value}h`)}
          className={cn('ml-auto shrink-0 text-foreground', task.remaining === undefined && cn('text-muted-foreground', onHover))}
          onSave={(value) => editing.onEdit(task, remainingWorkField, value)}
        />
      </span>
    </div>
  )
}

// A row's cell under one column; a card of the same row can be dropped in it.
function Cell({ rowKey, column, children }: { rowKey: string; column: string; children: ReactNode }) {
  const element = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)

  useEffect(() => {
    if (!element.current) return undefined
    const cell: CellDropData = { rowKey, column }
    return dropTargetForElements({
      element: element.current,
      canDrop: ({ source }) => isTaskDrag(source.data) && canDropInCell(taskDragData(source.data), cell),
      getData: () => ({ ...cell }),
      onDragEnter: () => setOver(true),
      onDragLeave: () => setOver(false),
      onDrop: () => setOver(false),
    })
  }, [rowKey, column])

  return (
    <div
      ref={element}
      className={cn('flex min-h-16 min-w-0 flex-col gap-1.5 rounded-sm bg-muted/50 px-3 py-1.5', over && 'bg-primary/10 ring-1 ring-primary ring-inset')}
    >
      {children}
    </div>
  )
}

// At the bottom of an item row's first cell: opens a new task card in its place.
function NewTaskButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`New task under ${title}`}
      onClick={onClick}
      className="-mx-1 flex cursor-pointer items-center gap-1 self-stretch rounded-md px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Plus className="size-3.5" />
      New task
    </button>
  )
}

// A task before it exists, as in Azure DevOps: only the title is typed. Enter, or
// leaving the box with a title in it, creates the task; Escape, or leaving it empty,
// creates nothing. The card stays until the board has reloaded with the real one; if
// the create fails, it stays open with the title kept.
function NewTaskCard({ type, onCreate, onClose }: { type: string; onCreate: (title: string) => Promise<unknown>; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [creating, setCreating] = useState(false)
  // Enter makes the box read-only, which doesn't stop a blur from sending it again.
  const sent = useRef(false)

  async function create() {
    const next = title.trim()
    if (!next) {
      onClose()
      return
    }
    if (sent.current) return
    sent.current = true
    setCreating(true)
    try {
      await onCreate(next)
      onClose()
    } catch {
      // The toast says why; the title stays so it can be sent again.
      sent.current = false
      setCreating(false)
    }
  }

  return (
    <div className={cn(card, 'flex flex-col gap-1.5 py-2 pr-2.5 pl-3')}>
      <TypeStripe type={type} />
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <TypeIcon type={type} />
        {creating ? 'Creating…' : `New ${type}`}
      </span>
      <Textarea
        autoFocus
        aria-label={`New ${type} title`}
        placeholder="Title"
        maxLength={255}
        rows={1}
        readOnly={creating}
        value={title}
        onChange={(event) => setTitle(event.target.value.replace(/\r?\n/g, ' '))}
        onBlur={() => void create()}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !creating) {
            event.preventDefault()
            onClose()
          }
          if (event.key !== 'Enter') return
          event.preventDefault()
          void create()
        }}
        className="-mx-1 min-h-0 w-[calc(100%+0.5rem)] resize-none rounded-md border-0 px-1 py-px leading-snug md:text-sm dark:bg-transparent"
      />
    </div>
  )
}

// The row's card in the first column: the backlog item, or Unparented.
function RowHead({ row, board, onToggle, onOpen, editing }: { row: Row; board: Board; onToggle: () => void; onOpen: (item: BoardItem) => void; editing: CardEditing }) {
  const title = rowTitle(row)
  const { item } = row
  return (
    <div className={cn(card, 'group/card flex flex-col gap-2 py-2 pr-2.5 pl-2')}>
      {item && <TypeStripe type={item.type} />}
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          aria-expanded
          aria-label={`Collapse ${title}`}
          onClick={onToggle}
          className="grid size-5 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ChevronDown className="size-3.5" />
        </button>
        <div className="flex min-w-0 flex-col gap-1">
          {item && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <TypeIcon type={item.type} />
              <span className="tabular-nums">{item.id}</span>
            </span>
          )}
          {item ? <Title title={title} className="font-semibold" onOpen={() => onOpen(item)} /> : <span className="leading-snug font-semibold">{title}</span>}
          {item ? (
            <>
              <AssigneePicker
                item={item}
                editing={editing}
                // When nobody is on it, it shows on hover so someone can be picked.
                className={cn('self-start text-xs text-muted-foreground', !item.assignedTo && onHover)}
                unassigned={unassigned()}
              />
              {/* Only the number is clickable; the "Effort" label stays as text. */}
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Effort
                <HoursField
                  value={item.effort}
                  label="Effort"
                  shown={(value) => value ?? '–'}
                  onSave={(value) => editing.onEdit(item, board.effortField, value)}
                />
              </span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">Tasks without a backlog item in this sprint</span>
          )}
        </div>
      </div>
    </div>
  )
}

// A folded row: one line with its progress.
function FoldedRow({ row, onToggle }: { row: Row; onToggle: () => void }) {
  const title = rowTitle(row)
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onToggle}
      className="flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg bg-muted/50 px-2 text-left hover:bg-muted"
    >
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      {row.item && <TypeIcon type={row.item.type} />}
      <span className="min-w-0 truncate font-medium">{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {row.tasks.length ? `${doneCount(row)} of ${plural(row.tasks.length, 'task')} done` : 'No tasks'}
      </span>
    </button>
  )
}

// The ids of the cards shown in a row's cell, top to bottom.
const cellIdsOf = (board: Board, rows: Row[], rowKey: string, column: string) =>
  rows.find((row) => row.key === rowKey)?.cells[board.columns.findIndex((candidate) => candidate.id === column)]?.map((task) => task.id) ?? []

// Option A of design/taskboard-options.html: the backlog item in a left column, the
// tasks as cards under the team's own columns. A title opens the item; state,
// assignee, effort and remaining work change on the card, and a card drags to
// another column of its row, or above or below another card of it.
export function TaskboardBoard({ board, rows, closed, onToggle, onOpen, editing, onMove, onCreateTask, scrollContainer }: TaskboardBoardProps) {
  // The row with a new task card open; one at a time.
  const [adding, setAdding] = useState<string>()

  // Read at the drop, so a reload of the board doesn't set the monitor up again. The
  // innermost target counts: a card, else the cell around it.
  const drop = useEffectEvent((drag: TaskDragData, target: Record<string | symbol, unknown>) => {
    const task = board.tasks.find((candidate) => candidate.id === drag.id)
    if (!task) return
    if (isCardDrop(target)) {
      const card = target as unknown as CardDropData
      const place = canDropOnCard(drag, card) ? taskPlace(cellIdsOf(board, rows, card.rowKey, card.column), drag.id, card.id, card.edge) : undefined
      if (place) onMove(task, card.column, place)
      return
    }
    const cell = target as unknown as CellDropData
    if (canDropInCell(drag, cell)) onMove(task, cell.column)
  })

  useEffect(() => {
    if (!scrollContainer.current) return undefined
    return combine(
      monitorForElements({
        canMonitor: ({ source }) => isTaskDrag(source.data),
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0]
          if (target) drop(taskDragData(source.data), target.data)
        },
      }),
      autoScrollForElements({ element: scrollContainer.current, canScroll: ({ source }) => isTaskDrag(source.data) }),
    )
  }, [scrollContainer])

  const grid = { gridTemplateColumns: `${rowHeadWidth} repeat(${board.columns.length}, minmax(9rem, 1fr))` } satisfies CSSProperties
  const minWidth = `calc(${rowHeadWidth} + ${board.columns.length} * 9.5rem)`

  return (
    <div className="flex flex-col gap-2 px-2 pb-3" style={{ minWidth }}>
      <div className="sticky top-0 z-10 grid items-baseline gap-2 border-b bg-background py-2.5" style={grid}>
        <span className="px-1 text-xs font-medium text-muted-foreground">Backlog item</span>
        {board.columns.map((column) => (
          <span key={column.id} className="truncate px-1 font-semibold" title={column.name}>
            {column.name}
          </span>
        ))}
      </div>
      {rows.map((row) =>
        closed.has(row.key) ? (
          <FoldedRow key={row.key} row={row} onToggle={() => onToggle(row.key)} />
        ) : (
          <div key={row.key} className="grid gap-2" style={grid}>
            <RowHead row={row} board={board} onToggle={() => onToggle(row.key)} onOpen={onOpen} editing={editing} />
            {row.cells.map((tasks, index) => (
              <Cell key={board.columns[index].id} rowKey={row.key} column={board.columns[index].id}>
                {tasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    rowKey={row.key}
                    cellIds={tasks.map((each) => each.id)}
                    onOpen={() => onOpen(task)}
                    editing={editing}
                  />
                ))}
                {index === 0 &&
                  row.item &&
                  (adding === row.key ? (
                    <NewTaskCard
                      type={board.taskType}
                      onCreate={(title) => onCreateTask(row.item as BoardItem, title)}
                      // Only this row's card closes, not one opened on another row since.
                      onClose={() => setAdding((current) => (current === row.key ? undefined : current))}
                    />
                  ) : (
                    <NewTaskButton title={rowTitle(row)} onClick={() => setAdding(row.key)} />
                  ))}
              </Cell>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
