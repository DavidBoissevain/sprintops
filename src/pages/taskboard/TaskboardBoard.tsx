import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { ChevronDown, ChevronRight, Clock, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { animateHeight } from '../../lib/animate-height.ts'
import { PersonName } from '../../components/person/Person.tsx'
import { TypeIcon, TypeStripe } from '../backlog/BacklogIcons.tsx'
import { titleField } from '../backlog/edit/item-edits.ts'
import { useInlineEdit, useSavedValue } from '../backlog/item-dialog/inline-edit.ts'
import { AssigneePicker, NobodyAvatar, PersonPicker, type CardEditing } from './CardPickers.tsx'
import { HoursField } from './HoursField.tsx'
import { liftCard } from './lifted-card.ts'
import {
  canDropInCell,
  canDropOnCard,
  isCardDrop,
  isPendingId,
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
  type NewTask,
  type Person,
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
  onCreateTask: (task: NewTask) => Promise<unknown>
  // The board's scroll area, which scrolls while a card is dragged near its edge.
  scrollContainer: RefObject<HTMLElement | null>
}

// The first column: the chevron's gutter (1.5rem), then the backlog item's card.
const rowHeadWidth = '13rem'

// Holds a row's chevron, left of its card or folded bar. The same for both, so
// folding doesn't shift the chevron.
const chevronBox = 'mt-2 mr-1 grid size-5 shrink-0 place-items-center rounded text-muted-foreground'

const rowTitle = (row: Row) => (row.kind === 'item' ? (row.item?.title ?? '') : 'Unparented')

// Shown only while the card is hovered or has the focus, for a value that is empty.
const onHover = 'opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 focus-visible:opacity-100'

// The title opens the item dialog, with the hover of the backlog's and sprints' titles.
// An `icon` sits inline before the text, so wrapped lines start back at the left.
function Title({ title, icon, className, onOpen }: { title: string; icon?: ReactNode; className?: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        '-mx-1 -my-px cursor-pointer self-start rounded-md px-1 py-px text-left leading-snug ring-inset transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        className,
      )}
    >
      {icon && <span className="mr-1.5 inline-block align-[-4px]">{icon}</span>}
      {title}
    </button>
  )
}

// Option A of design/taskboard-row-options-2.html: a square card with a straight
// stripe in the type's colour (TypeStripe) over its left border. Its text is smaller
// than the page's, as in Azure DevOps.
const card = 'relative rounded-sm border border-input bg-background text-xs shadow-sm'

// A task card fills its cell up to a fixed width, as in Azure DevOps, so it keeps
// its shape on a wide screen; the cell itself still grows with the board. As wide
// as the backlog item cards (rowHeadWidth without the gutter), so the board has one card width.
const taskCard = cn(card, 'w-full max-w-46')

const unassigned = (className?: string): ReactNode => (
  <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
    <NobodyAvatar />
    <span className="min-w-0 truncate">Unassigned</span>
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

// The card's "…" menu, in its top right while it is hovered or has the focus.
// `titleBox` gets the focus once the menu closes after Edit title.
function CardMenu({ title, titleBox, onRename, onDelete }: { title: string; titleBox: RefObject<HTMLTextAreaElement | null>; onRename: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`More for ${title}`}
            className={cn('-my-1 size-5 cursor-pointer text-muted-foreground', onHover, 'data-popup-open:opacity-100')}
          />
        }
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto" finalFocus={() => titleBox.current ?? true}>
        <DropdownMenuItem className="cursor-pointer" onClick={onRename}>
          <Pencil />
          Edit title
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" className="cursor-pointer" onClick={onDelete}>
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Its text keeps the card's size, not the Textarea's own.
const titleBoxClass = 'min-h-0 resize-none rounded-sm px-1.5 py-1 text-[length:inherit] leading-snug md:text-[length:inherit]'

// Holds a card's type icon at the height of the title's first line.
const iconBox = 'flex h-4.5 shrink-0 items-center'

// A task as a card: type icon, title and its "…" menu, then assignee and
// remaining hours. Edit title turns the title into a box in place: Enter or leaving
// it saves, Escape leaves it as it was. It drags to another column of its row, or above or below another card of it, where
// a line shows where it goes. A solid copy of it follows the pointer; the card itself
// stays faded in its place until the drop.
function TaskCard({ task, rowKey, cellIds, onOpen, editing }: TaskCardProps) {
  const element = useRef<HTMLDivElement>(null)
  const titleBox = useRef<HTMLTextAreaElement>(null)
  const [title, showSaved] = useSavedValue(task.title)
  const rename = useInlineEdit((draft) => {
    const next = draft.trim()
    if (next && next !== title) {
      showSaved(next)
      editing.onEdit(task, titleField, next)
    }
  })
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
        // Not while the hours or the title are being typed, so selecting text in the box doesn't drag.
        canDrag: () => !card.querySelector('input, textarea'),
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
    <div ref={element} className={cn(taskCard, 'group/card flex cursor-grab flex-col gap-1.5 py-2.5 pr-2.5 pl-3', dragging && 'opacity-40')}>
      {/* Centred in the gap between two cards, with a small circle at its left end. */}
      {edge && (
        <span aria-hidden className={cn('pointer-events-none absolute inset-x-0 h-0.5 rounded-full bg-primary', edge === 'top' ? '-top-1' : '-bottom-1')}>
          <span className="absolute top-1/2 -left-2 size-2 -translate-y-1/2 rounded-full border-2 border-primary bg-background" />
        </span>
      )}
      <TypeStripe type={task.type} />
      <div className="flex items-start gap-1.5">
        <span className={iconBox}>
          <TypeIcon type={task.type} />
        </span>
        {rename.draft === undefined ? (
          <Title title={title} className="min-w-0 break-words" onOpen={onOpen} />
        ) : (
          <Textarea
            ref={titleBox}
            autoFocus
            aria-label="Title"
            maxLength={255}
            rows={1}
            value={rename.draft}
            onChange={(event) => rename.setDraft(event.target.value.replace(/\r?\n/g, ' '))}
            // The whole title is selected, so typing replaces it and Backspace clears it.
            onFocus={(event) => event.target.select()}
            onBlur={() => rename.finish(true)}
            onKeyDown={rename.onKeyDown}
            // Its border and padding go out into the card's spacing, so the text stays where the title was and wraps the same.
            className={cn('min-w-0 flex-1', titleBoxClass, '-mx-[5px] -my-[3px] px-1 py-0.5')}
          />
        )}
        <span className={cn(iconBox, 'ml-auto')}>
          <CardMenu title={title} titleBox={titleBox} onRename={() => rename.start(title)} onDelete={() => editing.onDelete(task)} />
        </span>
      </div>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <AssigneePicker item={task} editing={editing} unassigned={unassigned()} />
        <HoursField
          value={task.remaining}
          label="Remaining work"
          // Empty, a faint clock shows on hover so it can be filled in.
          shown={(value) => (value === undefined ? <Clock aria-hidden className="size-3.5" /> : `${value}h`)}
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

// In the bottom left of an item row's first cell, however tall the row is: opens a
// new task card at the top of the cell. The hover covers only the button's own text.
function NewTaskButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`New task under ${title}`}
      onClick={onClick}
      className="-mx-1 mt-auto flex cursor-pointer items-center gap-1 self-start rounded-md px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Plus className="size-3.5" />
      New task
    </button>
  )
}

// The new task card open on a row, with what was typed in it when a create that
// failed opens it again.
interface Draft {
  rowKey: string
  title?: string
  assignedTo?: Person
}

interface NewTaskCardProps {
  type: string
  // Who the assignee can be picked from.
  people: Person[]
  initialTitle?: string
  initialAssignee?: Person
  onCreate: (title: string, assignedTo: Person | undefined) => void
  onClose: () => void
}

// A task before it exists, at the top of the cell, as in Azure DevOps: a title box
// and the assignee, nothing else. Enter, or leaving the card with a title in it,
// creates the task and closes the card at once, while the task shows below it; Escape, or leaving it empty, creates nothing. Picking the assignee
// doesn't count as leaving.
function NewTaskCard({ type, people, initialTitle = '', initialAssignee, onCreate, onClose }: NewTaskCardProps) {
  const [title, setTitle] = useState(initialTitle)
  const [assignedTo, setAssignedTo] = useState(initialAssignee)
  // Enter closes the card, and the blur as it goes must not send it again.
  const sent = useRef(false)
  // While the assignee list is open, the focus is in it, outside the card.
  const picking = useRef(false)

  function create() {
    if (sent.current) return
    sent.current = true
    const next = title.trim()
    if (next) onCreate(next, assignedTo)
    onClose()
  }

  return (
    <div
      // Focus events from the assignee list bubble here too, through the portal.
      onBlur={(event) => {
        if (picking.current || event.currentTarget.contains(event.relatedTarget)) return
        create()
      }}
      className={cn(taskCard, 'flex flex-col gap-1.5 py-2.5 pr-2.5 pl-3')}
    >
      <TypeStripe type={type} />
      <Textarea
        autoFocus
        aria-label={`New ${type} title`}
        maxLength={255}
        rows={1}
        value={title}
        onChange={(event) => setTitle(event.target.value.replace(/\r?\n/g, ' '))}
        onFocus={(event) => event.target.setSelectionRange(event.target.value.length, event.target.value.length)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            sent.current = true
            onClose()
          }
          if (event.key !== 'Enter') return
          event.preventDefault()
          create()
        }}
        className={titleBoxClass}
      />
      <span className="flex min-w-0 items-center text-xs text-muted-foreground">
        <PersonPicker
          person={assignedTo}
          people={people}
          onPick={setAssignedTo}
          unassigned={unassigned()}
          onOpenChange={(open) => {
            picking.current = open
          }}
        />
      </span>
    </div>
  )
}

// A task still being made, with a temporary id: laid out as a task card, but it
// can't be opened, changed or dragged until it has its real id.
function PendingTaskCard({ task }: { task: BoardTask }) {
  return (
    <div aria-busy className={cn(taskCard, 'flex flex-col gap-1.5 py-2.5 pr-2.5 pl-3')}>
      <TypeStripe type={task.type} />
      <div className="flex items-start gap-1.5">
        <span className={iconBox}>
          <TypeIcon type={task.type} />
        </span>
        <span className="min-w-0 leading-snug break-words">{task.title}</span>
      </div>
      <span className="flex min-w-0 items-center text-xs text-muted-foreground">
        {task.assignedTo ? <PersonName name={task.assignedTo.displayName} imageUrl={task.assignedTo.imageUrl} /> : unassigned()}
      </span>
    </div>
  )
}

// The row's first column: its chevron, then the card of the backlog item, or Unparented.
function RowHead({ row, board, onToggle, onOpen, editing }: { row: Row; board: Board; onToggle: () => void; onOpen: (item: BoardItem) => void; editing: CardEditing }) {
  const title = rowTitle(row)
  const { item } = row
  return (
    <div className="flex min-w-0">
      <button type="button" aria-expanded aria-label={`Collapse ${title}`} onClick={onToggle} className={cn(chevronBox, 'hover:bg-accent hover:text-foreground')}>
        <ChevronDown className="size-3.5" />
      </button>
      <div className={cn(card, 'group/card flex min-w-0 flex-1 flex-col gap-1 py-2.5 pr-2.5 pl-3')}>
        {item && <TypeStripe type={item.type} />}
        {item ? (
          <Title title={title} icon={<TypeIcon type={item.type} />} className="max-w-full font-medium break-words" onOpen={() => onOpen(item)} />
        ) : (
          <span className="leading-snug font-medium">{title}</span>
        )}
        {item ? (
          // As wide as the wider of assignee and effort, so the number's hover can reach
          // the right edge of the assignee's.
          <div className="flex max-w-full flex-col gap-1.5 self-start text-muted-foreground">
            <AssigneePicker
              item={item}
              editing={editing}
              // When nobody is on it, it shows on hover so someone can be picked.
              className={cn('self-start', !item.assignedTo && onHover)}
              unassigned={unassigned()}
            />
            {/* Only the number is clickable; the "Effort" label stays as text. */}
            <span className="flex items-center gap-2.5">
              Effort
              <HoursField
                value={item.effort}
                label="Effort"
                shown={(value) => value ?? '–'}
                className="flex-1"
                onSave={(value) => editing.onEdit(item, board.effortField, value)}
              />
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground">Tasks without a backlog item in this sprint</span>
        )}
      </div>
    </div>
  )
}

// A folded row: its chevron, then a bar with its title on one line. The bar's border
// and left padding match RowHead's card, so folding doesn't shift the type icon sideways.
function FoldedRow({ row, onToggle }: { row: Row; onToggle: () => void }) {
  const title = rowTitle(row)
  return (
    <button type="button" aria-expanded={false} onClick={onToggle} className="group/folded flex w-full min-w-0 cursor-pointer text-left">
      <span className={chevronBox}>
        <ChevronRight className="size-3.5" />
      </span>
      <span className="flex h-9 min-w-0 flex-1 items-center rounded-lg border border-transparent bg-muted/50 pr-2.5 pl-3 group-hover/folded:bg-muted">
        <span className="min-w-0 truncate leading-snug font-medium">
          {row.item && (
            <span className="mr-1.5 inline-block align-[-3px]">
              <TypeIcon type={row.item.type} />
            </span>
          )}
          {title}
        </span>
      </span>
    </button>
  )
}

// Holds a row, folded or open. When it folds or opens, one row or all at once, its
// height slides from where it was to its new height. The new layout shows at once,
// without a fade, so the chevron and title don't blink. Its height is kept up to date
// as it changes, so a fold starts from where the row was, even part way through the last one.
function FoldingRow({ folded, children }: { folded: boolean; children: ReactNode }) {
  const element = useRef<HTMLDivElement>(null)
  const height = useRef<number>(undefined)
  const wasFolded = useRef(folded)

  useEffect(() => {
    const row = element.current
    if (!row) return undefined
    const observer = new ResizeObserver(() => {
      height.current = row.offsetHeight
    })
    observer.observe(row)
    return () => observer.disconnect()
  }, [])

  // Before the paint, so the new layout never flashes at its full height. The
  // observer reports the new height only after this, so `height` is still the old one.
  useLayoutEffect(() => {
    if (folded === wasFolded.current) return undefined
    wasFolded.current = folded
    const row = element.current
    if (!row || height.current === undefined) return undefined
    return animateHeight(row, height.current, 150)
  }, [folded])

  return <div ref={element}>{children}</div>
}

// The ids of the made cards in a row's cell, top to bottom; a card still being
// made has no place among them yet.
const madeIds = (tasks: BoardTask[]) => tasks.flatMap((task) => (isPendingId(task.id) ? [] : [task.id]))
const cellIdsOf = (board: Board, rows: Row[], rowKey: string, column: string) =>
  madeIds(rows.find((row) => row.key === rowKey)?.cells[board.columns.findIndex((candidate) => candidate.id === column)] ?? [])

// Option A of design/taskboard-options.html: the backlog item in a left column, the
// tasks as cards under the team's own columns. A title opens the item; state,
// assignee, effort and remaining work change on the card, and a card drags to
// another column of its row, or above or below another card of it.
export function TaskboardBoard({ board, rows, closed, onToggle, onOpen, editing, onMove, onCreateTask, scrollContainer }: TaskboardBoardProps) {
  // The row with a new task card open; one at a time.
  const [adding, setAdding] = useState<Draft>()

  // The card closes at once. If the create fails, the toast says why and the card
  // opens again as it was, unless another one has been opened since.
  function create(rowKey: string, task: NewTask) {
    onCreateTask(task).catch(() => setAdding((current) => current ?? { rowKey, title: task.title, assignedTo: task.assignedTo }))
  }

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
        {/* Each name starts at the left edge of the cards below it. */}
        <span className="pl-6 text-xs font-medium text-muted-foreground">Backlog item</span>
        {board.columns.map((column) => (
          <span key={column.id} className="truncate pr-1 pl-3 font-semibold" title={column.name}>
            {column.name}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <FoldingRow key={row.key} folded={closed.has(row.key)}>
          {closed.has(row.key) ? (
            <FoldedRow row={row} onToggle={() => onToggle(row.key)} />
          ) : (
            <div className="grid gap-2" style={grid}>
              <RowHead row={row} board={board} onToggle={() => onToggle(row.key)} onOpen={onOpen} editing={editing} />
              {row.cells.map((tasks, index) => (
                <Cell key={board.columns[index].id} rowKey={row.key} column={board.columns[index].id}>
                  {index === 0 && row.item && adding?.rowKey === row.key && (
                    <NewTaskCard
                      type={board.taskType}
                      people={editing.people}
                      initialTitle={adding.title}
                      initialAssignee={adding.assignedTo}
                      onCreate={(title, assignedTo) => create(row.key, { item: row.item as BoardItem, title, assignedTo })}
                      // Only this card closes, not one opened since.
                      onClose={() => setAdding((current) => (current === adding ? undefined : current))}
                    />
                  )}
                  {tasks.map((task) =>
                    isPendingId(task.id) ? (
                      <PendingTaskCard key={task.id} task={task} />
                    ) : (
                      <TaskCard key={task.id} task={task} rowKey={row.key} cellIds={madeIds(tasks)} onOpen={() => onOpen(task)} editing={editing} />
                    ),
                  )}
                  {index === 0 && row.item && <NewTaskButton title={rowTitle(row)} onClick={() => setAdding({ rowKey: row.key })} />}
                </Cell>
              ))}
            </div>
          )}
        </FoldingRow>
      ))}
    </div>
  )
}
