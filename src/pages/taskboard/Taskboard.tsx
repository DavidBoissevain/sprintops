import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronDown, History, ListChecks } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { PersonAvatar, PersonName } from '../../components/person/Person.tsx'
import type { AzureDevOpsClient, Iteration } from '../../lib/azure-devops.ts'
import { firstNameFirst, formatSprintDates } from '../../lib/presentation.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { changesFor } from '../backlog/edit/bulk-edits.ts'
import type { ItemEdit } from '../backlog/edit/item-edits.ts'
import { ItemDialog } from '../backlog/item-dialog/ItemDialog.tsx'
import { useIterations } from '../backlog/item-dialog/use-item-details.ts'
import type { CardEditing } from './CardPickers.tsx'
import { DoTasksDialog } from './DoTasksDialog.tsx'
import { loadTaskboard, taskboardKey } from './taskboard-api.ts'
import {
  asNode,
  assignablePeople,
  buildRows,
  defaultSprint,
  doTaskCandidates,
  everyone,
  isTask,
  peopleOf,
  personKey,
  pickableSprints,
  remainingWorkField,
  toDialogItem,
  type BoardItem,
  type BoardTask,
} from './taskboard-logic.ts'
import { TaskboardBoard } from './TaskboardBoard.tsx'
import { TaskboardEmpty } from './TaskboardEmpty.tsx'
import { useEditBoard } from './use-edit-board.ts'
import { useMakeDoTasks } from './use-make-do-tasks.ts'
import { useMakeTask } from './use-make-task.ts'
import { useMoveTask } from './use-move-task.ts'

const datesOf = (sprint: Iteration) =>
  sprint.attributes.startDate && sprint.attributes.finishDate ? formatSprintDates(sprint.attributes.startDate, sprint.attributes.finishDate) : undefined

const currentBadge = <span className="shrink-0 rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary">Current</span>

// The picker's items mount each time it opens; center the one this is put on in the
// list. Defined once so React calls it only on mount, not on every render.
const scrollToCenter = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'center' })

// A sprint's taskboard (option A of design/taskboard-options.html): the team's
// columns, a row per backlog item, and "Make do tasks". A title opens the item
// dialog; state, assignee, effort and remaining work change on the cards, and a card
// drags to another column of its row, or above or below another card of it. Each
// item row's first column has "New task", which types a task in place. The
// sprint, person and folded rows last for the visit. A card's "…" menu edits its
// title or deletes it (`onDeleteTask`, with Undo).
export function Taskboard({
  client,
  backlogTree,
  onDeleteTask,
}: {
  client: AzureDevOpsClient
  backlogTree: BacklogNode[]
  onDeleteTask: (task: BoardTask) => void
}) {
  const iterations = useIterations(client)
  const [chosenId, setChosenId] = useState<string>()
  const sprints = iterations.data ?? []
  const sprint = sprints.find((iteration) => iteration.id === chosenId) ?? defaultSprint(sprints)
  // Older sprints stay out of the picker until asked for, for the rest of the visit.
  const [showOlder, setShowOlder] = useState(false)
  const recent = pickableSprints(sprints, sprint?.id)
  const older = sprints.filter((iteration) => !recent.includes(iteration))
  const pickable = showOlder ? sprints : recent
  // The picker opens scrolled to the current sprint, else to the picked one.
  const anchorId = (sprints.find((iteration) => iteration.attributes.timeFrame === 'current') ?? sprint)?.id

  // "Show older sprints" puts them above the list without moving it: the first sprint
  // listed before stays where it was on screen, and the older ones are a scroll up.
  const pickerRef = useRef<HTMLDivElement>(null)
  const keepInPlace = useRef<{ id: string; top: number }>(undefined)
  const sprintRow = (id: string) => pickerRef.current?.querySelector<HTMLElement>(`[data-sprint-id="${CSS.escape(id)}"]`)

  function revealOlder() {
    const first = recent[0] && sprintRow(recent[0].id)
    if (first) keepInPlace.current = { id: recent[0].id, top: first.getBoundingClientRect().top }
    setShowOlder(true)
  }

  useLayoutEffect(() => {
    const kept = keepInPlace.current
    keepInPlace.current = undefined
    const picker = pickerRef.current
    const row = kept && sprintRow(kept.id)
    if (!kept || !picker || !row) return
    // The clicked item had focus and is gone now. Left so, Base UI refocuses an item in a
    // microtask without preventScroll, which scrolls the list to the top. Focusing the
    // sprint that stays put here, before that microtask, keeps it from stepping in, and
    // arrow keys go on from there.
    row.focus({ preventScroll: true })
    picker.scrollTop += row.getBoundingClientRect().top - kept.top
  }, [showOlder])
  const [person, setPerson] = useState(everyone)
  const [closed, setClosed] = useState(() => new Set<string>())
  const [making, setMaking] = useState(false)
  // A copy of the card, so the dialog stays open if a reload drops it from the board.
  const [openItem, setOpenItem] = useState<{ item: BoardItem; task: boolean }>()

  const board = useQuery({
    queryKey: taskboardKey(client, sprint?.id),
    queryFn: () => loadTaskboard(client, sprint?.id ?? ''),
    enabled: sprint !== undefined,
  })
  const makeDoTasks = useMakeDoTasks(client, board.data?.taskType)
  const makeTask = useMakeTask(client, sprint?.id)
  const editBoard = useEditBoard(client, sprint?.id)
  const moveTask = useMoveTask(client, sprint?.id)
  // The board's scroll area, which scrolls while a card is dragged near its edge.
  const scrollArea = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => (board.data ? buildRows(board.data, person) : []), [board.data, person])
  const people = useMemo(() => (board.data ? peopleOf(board.data) : { people: [], unassigned: false }), [board.data])
  const candidates = useMemo(() => (board.data ? doTaskCandidates(board.data) : []), [board.data])
  const assignable = useMemo(() => (board.data ? assignablePeople(board.data, backlogTree) : []), [board.data, backlogTree])
  const effortField = board.data?.effortField ?? ''
  const editing: CardEditing = {
    people: assignable,
    onEdit: (item: BoardItem, field: string, value: ItemEdit['value']) => {
      const [change] = changesFor([asNode(item, effortField)], field, () => value)
      if (change) editBoard.mutate(change)
    },
    onDelete: (task) => {
      if (openItem?.item.id === task.id) setOpenItem(undefined)
      onDeleteTask(task)
    },
  }
  const anyOpen = rows.some((row) => !closed.has(row.key))
  const chosenPerson = people.people.find((who) => personKey(who) === person)
  const personLabel = person === everyone ? 'All' : person === '' ? 'Unassigned' : firstNameFirst(chosenPerson?.displayName ?? 'All')

  function pickSprint(id: string) {
    setChosenId(id)
    setPerson(everyone)
    setOpenItem(undefined)
  }

  function toggle(key: string) {
    setClosed((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const makeButton = (
    <Button className="cursor-pointer" disabled={!candidates.length || makeDoTasks.isPending} onClick={() => setMaking(true)}>
      <ListChecks />
      {makeDoTasks.isPending ? 'Making "do" tasks…' : 'Make do tasks'}
    </Button>
  )

  return (
    <>
      <PageHeader
        title="Taskboard"
        toolbar={
          sprint && (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" className="cursor-pointer" />}>
                  <CalendarDays className="text-muted-foreground" />
                  {sprint.name}
                  {sprint.attributes.timeFrame === 'current' && currentBadge}
                  <ChevronDown className="text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent ref={pickerRef} align="start" className="max-h-80 w-auto max-w-md min-w-64">
                  {!showOlder && older.length > 0 && (
                    <>
                      <DropdownMenuItem closeOnClick={false} onClick={revealOlder} className="cursor-pointer text-muted-foreground">
                        <History />
                        Show older sprints
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuRadioGroup value={sprint.id} onValueChange={(value: string) => pickSprint(value)}>
                    {pickable.map((iteration) => (
                      <DropdownMenuRadioItem
                        key={iteration.id}
                        ref={iteration.id === anchorId ? scrollToCenter : undefined}
                        data-sprint-id={iteration.id}
                        value={iteration.id}
                        closeOnClick
                        className="cursor-pointer"
                      >
                        <span className="truncate">{iteration.name}</span>
                        {datesOf(iteration) && <span className="ml-3 shrink-0 text-xs text-muted-foreground tabular-nums">{datesOf(iteration)}</span>}
                        {iteration.attributes.timeFrame === 'current' && currentBadge}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  {/* The hidden older sprints, laid out like the rows above but invisible and
                      without height, so the picker is as wide from the start as once they
                      show (up to max-w-md, past which names are cut off). */}
                  {!showOlder && older.length > 0 && (
                    <div aria-hidden="true" className="invisible h-0 overflow-hidden">
                      {older.map((iteration) => (
                        <div key={iteration.id} className="flex gap-1.5 pr-8 pl-1.5 text-sm whitespace-nowrap">
                          <span>{iteration.name}</span>
                          {datesOf(iteration) && <span className="ml-3 text-xs tabular-nums">{datesOf(iteration)}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      className={cn('cursor-pointer', person !== everyone && 'bg-primary/5 hover:bg-primary/10')}
                    />
                  }
                >
                  <span className="font-normal text-muted-foreground">Person:</span>
                  {chosenPerson && <PersonAvatar name={chosenPerson.displayName} imageUrl={chosenPerson.imageUrl} />}
                  <span className={cn(person !== everyone && 'text-primary')}>{personLabel}</span>
                  <ChevronDown className="text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-h-80 w-auto min-w-56">
                  <DropdownMenuRadioGroup value={person} onValueChange={(value: string) => setPerson(value)}>
                    <DropdownMenuRadioItem value={everyone} closeOnClick className="cursor-pointer">
                      All
                    </DropdownMenuRadioItem>
                    {(people.people.length > 0 || people.unassigned) && <DropdownMenuSeparator />}
                    {people.people.map((who) => (
                      <DropdownMenuRadioItem key={personKey(who)} value={personKey(who)} closeOnClick className="cursor-pointer">
                        <PersonName name={who.displayName} imageUrl={who.imageUrl} />
                      </DropdownMenuRadioItem>
                    ))}
                    {people.unassigned && (
                      <DropdownMenuRadioItem value="" closeOnClick className="cursor-pointer">
                        Unassigned
                      </DropdownMenuRadioItem>
                    )}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )
        }
        actions={
          board.data && (
            <>
              {rows.length > 0 && (
                <Button
                  variant="ghost"
                  className="cursor-pointer"
                  onClick={() => setClosed(anyOpen ? new Set([...closed, ...rows.map((row) => row.key)]) : new Set())}
                >
                  {anyOpen ? 'Collapse all' : 'Expand all'}
                </Button>
              )}
              {candidates.length ? (
                makeButton
              ) : (
                <Tooltip>
                  <TooltipTrigger render={<span />}>{makeButton}</TooltipTrigger>
                  <TooltipContent side="bottom">Every backlog item in this sprint has a "do" task</TooltipContent>
                </Tooltip>
              )}
            </>
          )
        }
      />
      <div ref={scrollArea} className="min-h-0 flex-1 overflow-auto border-t bg-background md:rounded-lg md:border md:shadow-sm">
        {iterations.isPending && <p className="p-3 text-muted-foreground">Loading the team's sprints…</p>}
        {iterations.isError && (
          <p role="alert" className="p-3">
            Could not load the team's sprints: {iterations.error.message}
          </p>
        )}
        {iterations.data && !sprint && <p className="p-3 text-muted-foreground">This team has no sprints yet.</p>}
        {sprint && board.isPending && <p className="p-3 text-muted-foreground">Loading the taskboard…</p>}
        {board.isError && (
          <p role="alert" className="p-3">
            Could not load the taskboard: {board.error.message}
          </p>
        )}
        {board.data && rows.length === 0 && (
          person === everyone ? (
            <TaskboardEmpty title="Nothing planned yet">
              No backlog items are planned in {sprint?.name}. Once items are added to this sprint, they show up here with their tasks.
            </TaskboardEmpty>
          ) : (
            <TaskboardEmpty title={`No tasks for ${personLabel}`}>
              {person === '' ? `Every task in ${sprint?.name} has someone on it.` : `${personLabel} has no tasks in ${sprint?.name}.`} Pick another person
              to see their part of the board.
            </TaskboardEmpty>
          )
        )}
        {board.data && rows.length > 0 && (
          <TaskboardBoard
            board={board.data}
            rows={rows}
            closed={closed}
            onToggle={toggle}
            onOpen={(item) => setOpenItem({ item, task: isTask(board.data, item) })}
            editing={editing}
            onMove={(task, column, place) => moveTask.mutate({ task, column, place })}
            onCreateTask={(task) => makeTask.mutateAsync(task)}
            scrollContainer={scrollArea}
          />
        )}
      </div>
      {making && board.data && sprint && (
        <DoTasksDialog items={candidates} sprintName={sprint.name} onCreate={(items) => makeDoTasks.mutate(items)} onClose={() => setMaking(false)} />
      )}
      {openItem && board.data && (
        <ItemDialog
          key={openItem.item.id}
          item={toDialogItem(openItem.item)}
          client={client}
          // A task has remaining work where a backlog item has effort.
          effortField={openItem.task ? remainingWorkField : board.data.effortField}
          effortLabel={openItem.task ? 'Remaining work' : 'Effort'}
          tree={backlogTree}
          extraPeople={assignable}
          onClose={() => setOpenItem(undefined)}
        />
      )}
    </>
  )
}
