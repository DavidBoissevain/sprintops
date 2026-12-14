import { Check, Copy, X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { AzureDevOpsError } from '../../lib/azure-devops.ts'
import { formatDate, initials } from '../../lib/presentation.ts'
import { animateHeight } from './animate-height.ts'
import type { BacklogItem, BacklogNode } from './backlog-tree.ts'
import { StatusIcon, TypeIcon } from './BacklogIcons.tsx'
import { iterationLabel, type ItemClient } from './item-details.ts'
import {
  assigneeField,
  descriptionField,
  iterationField,
  iterationOptions,
  parseEffort,
  peopleFromBacklog,
  stateField,
  titleField,
  type ItemEdit,
} from './item-edits.ts'
import { RichText } from './RichText.tsx'
import { useEditItem } from './use-edit-item.ts'
import { useItemDetails } from './use-item-details.ts'

// Tiptap loads on the first edit, so reading an item doesn't pay for it.
const DescriptionEditor = lazy(() => import('./DescriptionEditor.tsx'))

function Person({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar size="sm" className={cn('shrink-0 data-[size=sm]:size-5', className)}>
      <AvatarFallback className="text-[0.5625rem] font-medium">{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-start gap-2.5">
      <dt className="w-17 shrink-0 leading-8 text-muted-foreground">{label}</dt>
      <dd className="flex min-h-8 min-w-0 flex-1 flex-col justify-center">{children}</dd>
    </div>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <span className="text-muted-foreground">{children}</span>

const Failure = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-muted-foreground">
    {children}
  </p>
)

function TextSkeleton() {
  return (
    <div className="flex flex-col gap-2 py-1">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
  )
}

const isGone = (error: Error | null) => error instanceof AzureDevOpsError && error.status === 404

// A value that turns into its editor on click. The hover background shows it can be changed.
const editableValue =
  '-mx-2 flex min-h-8 max-w-[calc(100%+1rem)] min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent'

// Escape leaves the editor without closing the dialog, and Enter saves.
// `onCommit` returns false to keep the editor open, such as for invalid input.
function useInlineEdit(onCommit: (draft: string) => false | void) {
  const [draft, setDraft] = useState<string>()
  // Blur can follow Enter or Escape as the editor goes away; only the first counts.
  const finished = useRef(false)

  function start(value: string) {
    finished.current = false
    setDraft(value)
  }

  function finish(save: boolean) {
    if (finished.current || draft === undefined) return
    if (save && onCommit(draft) === false) return
    finished.current = true
    setDraft(undefined)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault()
      finish(true)
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      finish(false)
    }
  }

  return { draft, setDraft, start, finish, onKeyDown }
}

// The cache takes the optimistic edit a moment after the editor closes, so the
// saved value is shown from the start instead of the old one flashing back.
// The next value from outside, the edit landing or a reload, takes over.
function useSavedValue<T>(value: T) {
  const [saved, setSaved] = useState<{ value: T; over: T }>()
  const current = saved !== undefined && Object.is(saved.over, value)
  if (saved !== undefined && !current) setSaved(undefined)
  return [current ? saved.value : value, (next: T) => setSaved({ value: next, over: value })] as const
}

// Where in `within`'s text the pointer is, as a character offset, or undefined if it is outside the text.
function textOffsetAt(within: Element, x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y)
  if (position) return within.contains(position.offsetNode) ? position.offset : undefined
  const range = document.caretRangeFromPoint?.(x, y)
  return range && within.contains(range.startContainer) ? range.startOffset : undefined
}

function TitleField({ title: loaded, editable, onSave }: { title: string; editable: boolean; onSave: (title: string) => void }) {
  const [title, showSaved] = useSavedValue(loaded)
  // The editor puts the caret where the title was clicked, so a word can be fixed in place.
  const caret = useRef(0)
  const edit = useInlineEdit((draft) => {
    const next = draft.trim()
    if (next && next !== title) {
      showSaved(next)
      onSave(next)
    }
  })
  const heading = 'text-[1.75rem] leading-[1.2] font-semibold tracking-tight'

  if (edit.draft === undefined) {
    return (
      <DialogTitle className={heading}>
        <button
          type="button"
          disabled={!editable}
          onClick={(event) => {
            // A keyboard press has no pointer position (detail 0), so the caret goes to the end.
            const offset = event.detail > 0 ? textOffsetAt(event.currentTarget, event.clientX, event.clientY) : undefined
            caret.current = offset ?? title.length
            edit.start(title)
          }}
          className="-mx-1.5 cursor-text rounded-md px-1.5 text-left outline-none disabled:cursor-default hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
        >
          {title}
        </button>
      </DialogTitle>
    )
  }

  return (
    <div>
      <DialogTitle className="sr-only">{title}</DialogTitle>
      <Textarea
        autoFocus
        aria-label="Title"
        maxLength={255}
        value={edit.draft}
        onChange={(event) => edit.setDraft(event.target.value)}
        onFocus={(event) => event.target.setSelectionRange(caret.current, caret.current)}
        onBlur={() => edit.finish(true)}
        onKeyDown={edit.onKeyDown}
        // No border, which would push the text 1px and narrow the line; the focus ring shows the editor.
        className={cn('-mx-1.5 min-h-0 w-[calc(100%+0.75rem)] resize-none rounded-md border-0 px-1.5 py-0 md:text-[1.75rem]', heading)}
      />
    </div>
  )
}

// The ID, copied on click. The copy icon shows on hover, and a check for a moment after.
function CopyId({ id }: { id: number }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function copy() {
    void navigator.clipboard.writeText(String(id)).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <Button
      variant="ghost"
      size="xs"
      onClick={copy}
      aria-label={copied ? `Copied ${id}` : `Copy ID ${id}`}
      className="-mx-2 text-[0.8125rem] font-normal text-muted-foreground tabular-nums"
    >
      {id}
      {copied ? <Check className="text-primary" /> : <Copy className="opacity-0 group-hover/button:opacity-100 group-focus-visible/button:opacity-100" />}
    </Button>
  )
}

function EffortField({ effort: loaded, editable, onSave }: { effort?: number; editable: boolean; onSave: (effort: number | undefined) => void }) {
  const [effort, showSaved] = useSavedValue(loaded)
  const [invalid, setInvalid] = useState(false)
  const edit = useInlineEdit((draft) => {
    const parsed = parseEffort(draft)
    if (!parsed) {
      setInvalid(true)
      return false
    }
    setInvalid(false)
    if (parsed.value !== effort) {
      showSaved(parsed.value)
      onSave(parsed.value)
    }
  })

  if (edit.draft === undefined) {
    return (
      <button type="button" disabled={!editable} onClick={() => edit.start(effort?.toString() ?? '')} className={cn(editableValue, 'tabular-nums')}>
        {effort ?? <Empty>No effort</Empty>}
      </button>
    )
  }

  return (
    <>
      <Input
        autoFocus
        aria-label="Effort"
        inputMode="decimal"
        aria-invalid={invalid}
        value={edit.draft}
        onChange={(event) => edit.setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => edit.finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setInvalid(false)
          edit.onKeyDown(event)
        }}
        // Sits exactly where the value was, on the hover background it had when clicked:
        // no border to move the text, and the focus ring shows the editor.
        className="-mx-2 h-8 w-[calc(100%+1rem)] rounded-md border-0 bg-muted px-2 text-[0.8125rem] tabular-nums md:text-[0.8125rem] dark:bg-muted"
      />
      {invalid && <span className="mt-1 text-xs text-destructive">Enter a number of 0 or more</span>}
    </>
  )
}

// A failure in the editor, or in loading it, shows in place of a white page.
class EditorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-start gap-2">
        <Failure>Could not open the editor: {this.state.error.message}</Failure>
        <Button variant="outline" size="sm" onClick={this.props.onClose}>
          Back to the description
        </Button>
      </div>
    )
  }
}

interface SaveCallbacks {
  onSuccess: () => void
  onError: () => void
}

// Opens on a click on the text, but not on a link, or after selecting text to copy.
// Save and Cancel, unlike the other fields: a description takes a while to write.
function DescriptionField({
  description,
  editable,
  loadAttachment,
  onSave,
  onDirtyChange,
}: {
  description: string | undefined
  editable: boolean
  loadAttachment: (url: string) => Promise<Blob>
  onSave: (html: string | undefined, callbacks: SaveCallbacks) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  // `start` is the description as editing began, to spot an edit made in DevOps meanwhile.
  // `height` is the description's height as shown, for the editor to grow from.
  const [editing, setEditing] = useState<{ start: string | undefined; caret?: { x: number; y: number }; height?: number }>()
  const [saving, setSaving] = useState(false)
  // Set once the conflict has been shown: saving again replaces the other edit.
  const [conflict, setConflict] = useState(false)
  // The description or the editor, whichever shows, for the other to grow or shrink from.
  const fieldRef = useRef<HTMLDivElement>(null)
  // The editor's height as it closed, for the description to shrink from.
  const shrinkFrom = useRef<number>(undefined)

  function start(caret?: { x: number; y: number }) {
    shrinkFrom.current = undefined
    setEditing({ start: description, caret, height: fieldRef.current?.offsetHeight })
  }

  function close() {
    shrinkFrom.current = fieldRef.current?.offsetHeight
    setEditing(undefined)
    setSaving(false)
    setConflict(false)
    onDirtyChange(false)
  }

  function save(html: string | undefined) {
    // A reload while editing brings a new `rev`, so the write itself wouldn't fail.
    if (!conflict && description !== editing?.start) {
      setConflict(true)
      return
    }
    setSaving(true)
    onSave(html, { onSuccess: close, onError: () => setSaving(false) })
  }

  function onViewClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as Element).closest('a[href]')) return
    if (window.getSelection()?.isCollapsed === false) return
    start({ x: event.clientX, y: event.clientY })
  }

  // Before the first paint of the description, so the editor's room never flashes away.
  useLayoutEffect(() => {
    if (!editing && fieldRef.current && shrinkFrom.current !== undefined) return animateHeight(fieldRef.current, shrinkFrom.current)
  }, [editing])

  if (editing) {
    return (
      <div ref={fieldRef}>
        <EditorBoundary onClose={close}>
          <Suspense fallback={<TextSkeleton />}>
            <DescriptionEditor
              html={editing.start}
              loadAttachment={loadAttachment}
              caret={editing.caret}
              growFrom={editing.height}
              saving={saving}
              notice={
                conflict && (
                  <p role="alert" className="mt-2 text-destructive">
                    The description was changed in Azure DevOps while you were editing. Save again to replace it with yours, or Cancel to
                    see the new one.
                  </p>
                )
              }
              onSave={save}
              onCancel={close}
              onDirtyChange={onDirtyChange}
            />
          </Suspense>
        </EditorBoundary>
      </div>
    )
  }

  return (
    <div ref={fieldRef}>
      {editable && (
        <Button variant="outline" size="xs" onClick={() => start()} className="sr-only focus-visible:not-sr-only focus-visible:mb-2">
          Edit description
        </Button>
      )}
      <div onClick={editable ? onViewClick : undefined} className={cn('-mx-2 rounded-md px-2 py-1', editable && 'cursor-text hover:bg-muted')}>
        {description ? <RichText html={description} loadAttachment={loadAttachment} /> : <Empty>No description</Empty>}
      </div>
    </div>
  )
}

interface PickerOption {
  id: string
  keywords: string[]
  content: ReactNode
  checked: boolean
  pick: () => void
}

// Opens with the current option centred in the list, for long lists of sprints.
function centreChecked(list: HTMLDivElement | null) {
  const checked = list?.querySelector<HTMLElement>('[data-checked=true]')
  if (list && checked) list.scrollTop = checked.offsetTop - (list.clientHeight - checked.offsetHeight) / 2
}

// A list in a popover, like the filter buttons, but closing on a pick.
// The current option starts highlighted, so the arrow keys move on from it.
function Picker({
  label,
  editable,
  searchable = true,
  options,
  empty,
  children,
}: {
  label: string
  editable: boolean
  searchable?: boolean
  options: PickerOption[]
  empty: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  // Stable, so it runs as the list opens and not again on every render while scrolling.
  const listRef = useCallback((element: HTMLDivElement | null) => {
    list.current = element
    centreChecked(element)
  }, [])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger disabled={!editable} render={<button type="button" className={editableValue} />}>
        {children}
      </PopoverTrigger>
      {/* Without a search field the list takes the focus, for the arrow keys.
          As wide as the value it opens from, so it lines up with the column. */}
      <PopoverContent align="start" initialFocus={searchable ? true : list} className="w-(--anchor-width) gap-0 p-0">
        <Command defaultValue={options.find((option) => option.checked)?.id}>
          {searchable && <CommandInput placeholder={`Find ${label}…`} aria-label={`Find ${label}`} />}
          {/* Positioned, so the options' offsetTop is measured from the list. */}
          <CommandList ref={listRef} label={`Choose a ${label}`} className="relative">
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.id}
                  value={option.id}
                  keywords={option.keywords}
                  data-checked={option.checked}
                  onSelect={() => {
                    setOpen(false)
                    if (!option.checked) option.pick()
                  }}
                >
                  {option.content}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

interface ItemDialogProps {
  item: BacklogItem
  client: ItemClient
  effortField: string
  // The team's backlog, for the people who can be assigned.
  tree: BacklogNode[]
  onClose: () => void
}

export function ItemDialog({ item, client, effortField, tree, onClose }: ItemDialogProps) {
  const { details, comments, iterations, states } = useItemDetails(client, item.id, item.type, effortField)
  const edit = useEditItem(client, item.id)
  const save = (field: string, value: ItemEdit['value']) => edit.mutate({ field, value })
  // Closing the dialog with an unsaved description asks first.
  const [descriptionDirty, setDescriptionDirty] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const { title, type, state, assignedTo } = details.data ?? item
  const iteration = details.data && iterationLabel(details.data.iterationPath, iterations.data)
  const editable = details.data !== undefined && !isGone(details.error)

  const currentAssignee = details.data?.assignee
  const people = useMemo(() => peopleFromBacklog(tree, currentAssignee), [tree, currentAssignee])
  const sprints = details.data && iterationOptions(iterations.data ?? [], details.data.iterationPath)

  const stateOptions: PickerOption[] = (states.data ?? []).map(({ name }) => ({
    id: `state:${name}`,
    keywords: [name],
    content: (
      <>
        <StatusIcon state={name} />
        <span className="truncate">{name}</span>
      </>
    ),
    checked: name === state,
    pick: () => save(stateField, name),
  }))

  const assigneeOptions: PickerOption[] = [
    {
      id: 'assignee:none',
      keywords: ['Unassigned'],
      content: <span className="text-muted-foreground">Unassigned</span>,
      checked: !currentAssignee,
      pick: () => save(assigneeField, undefined),
    },
    ...people.map((person) => ({
      id: `assignee:${person.uniqueName}`,
      keywords: [person.displayName],
      content: (
        <>
          <Person name={person.displayName} />
          <span className="truncate">{person.displayName}</span>
        </>
      ),
      checked: person.uniqueName.toLowerCase() === currentAssignee?.uniqueName.toLowerCase(),
      pick: () => save(assigneeField, person),
    })),
  ]

  const iterationPickerOptions: PickerOption[] = sprints
    ? [
        {
          id: 'iteration:none',
          keywords: ['No sprint'],
          content: <span className="text-muted-foreground">No sprint</span>,
          checked: !iteration,
          pick: () => save(iterationField, sprints.noSprint),
        },
        ...sprints.sprints.map((sprint) => ({
          id: `iteration:${sprint.path}`,
          keywords: [sprint.name],
          // Dates under the name, as in the value, to fit the narrow list.
          content: (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{sprint.name}</span>
              {sprint.dates && <span className="text-xs text-muted-foreground">{sprint.dates}</span>}
            </span>
          ),
          checked: sprint.path === details.data?.iterationPath,
          pick: () => save(iterationField, sprint.path),
        })),
      ]
    : []

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return
        if (descriptionDirty) setConfirmDiscard(true)
        else onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(776px,calc(100svh-2rem))] flex-col gap-0 overflow-hidden p-0 text-[0.8125rem] sm:max-w-[min(960px,calc(100%-2rem))]"
      >
        <DialogClose
          render={<Button variant="ghost" size="icon" aria-label="Close" className="absolute top-2.5 right-2.5 z-10 text-muted-foreground" />}
        >
          <X className="size-5" />
        </DialogClose>

        {/* On a phone the left column dissolves, so the properties can sit between the title and the text. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          <div className="contents md:block md:min-w-0 md:flex-1 md:overflow-y-auto md:px-9 md:pt-9 md:pb-6">
            {/* Room on the right on a phone, where the close button sits over the title. */}
            <div className="order-1 px-4 pt-5 pr-12 pb-5 md:p-0 md:pb-6">
              <TitleField title={title} editable={editable} onSave={(next) => save(titleField, next)} />
              <div className="mt-2 flex min-w-0 items-center gap-2 text-muted-foreground">
                <TypeIcon type={type} />
                <span className="min-w-0 truncate">{type}</span>
                <CopyId id={item.id} />
              </div>
            </div>

            <div className="order-3 px-4 pt-5 pb-6 md:p-0">
              {/* Checked first: a deleted item can still be in the cache. */}
              {isGone(details.error) ? (
                <Failure>This item no longer exists in Azure DevOps.</Failure>
              ) : details.data ? (
                <DescriptionField
                  description={details.data.description}
                  editable={editable}
                  loadAttachment={client.attachment}
                  onSave={(html, callbacks) => edit.mutate({ field: descriptionField, value: html }, callbacks)}
                  onDirtyChange={setDescriptionDirty}
                />
              ) : details.isError ? (
                <Failure>Could not load this item: {details.error.message}</Failure>
              ) : (
                <TextSkeleton />
              )}

              <h3 className="mt-7 mb-3 font-semibold">Discussion</h3>
              {comments.data ? (
                comments.data.length > 0 ? (
                  <ol className="flex flex-col gap-3.5">
                    {comments.data.map((comment) => (
                      <li key={comment.id} className="flex gap-2.5">
                        <Person name={comment.createdBy.displayName} className="data-[size=sm]:size-5.5" />
                        <div className="min-w-0 flex-1">
                          <p>
                            <span className="font-medium">{comment.createdBy.displayName}</span>{' '}
                            <span className="text-muted-foreground">{formatDate(comment.createdDate)}</span>
                          </p>
                          <RichText html={comment.renderedText} loadAttachment={client.attachment} />
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Empty>No comments</Empty>
                )
              ) : comments.isError ? (
                <Failure>Could not load the discussion: {comments.error.message}</Failure>
              ) : (
                <TextSkeleton />
              )}
            </div>
          </div>

          <dl className="order-2 flex shrink-0 flex-col gap-2 border-y bg-sidebar/40 px-4 py-4 md:w-80 md:border-y-0 md:border-l md:pt-12 md:pb-5">
            <Property label="State">
              <Picker
                label="state"
                editable={editable}
                searchable={false}
                options={stateOptions}
                empty={states.isError ? 'Could not load the states' : states.isPending ? 'Loading…' : 'Nothing found'}
              >
                <StatusIcon state={state} />
                <span className="min-w-0 truncate">{state}</span>
              </Picker>
            </Property>
            <Property label="Assignee">
              <Picker label="person" editable={editable} options={assigneeOptions} empty="Nobody found">
                {assignedTo ? (
                  <>
                    <Person name={assignedTo} />
                    <span className="min-w-0 truncate">{assignedTo}</span>
                  </>
                ) : (
                  <Empty>Unassigned</Empty>
                )}
              </Picker>
            </Property>
            <Property label="Effort">
              {details.data ? (
                <EffortField effort={details.data.effort} editable={editable} onSave={(effort) => save(effortField, effort)} />
              ) : (
                details.isPending && <Skeleton className="h-3.5 w-8" />
              )}
            </Property>
            <Property label="Iteration">
              {details.data ? (
                <Picker
                  label="sprint"
                  editable={editable}
                  options={iterationPickerOptions}
                  empty={iterations.isError ? 'Could not load the sprints' : iterations.isPending ? 'Loading…' : 'Nothing found'}
                >
                  {iteration ? (
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{iteration.name}</span>
                      {iteration.dates && <span className="text-muted-foreground">{iteration.dates}</span>}
                    </span>
                  ) : (
                    <Empty>No sprint</Empty>
                  )}
                </Picker>
              ) : (
                details.isPending && <Skeleton className="h-3.5 w-20" />
              )}
            </Property>
          </dl>
        </div>

        {/* Inside the dialog, so it counts as part of it and not as a click outside. */}
        <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Discard changes?</AlertDialogTitle>
              <AlertDialogDescription>Your changes to the description haven't been saved.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onClose}>
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
