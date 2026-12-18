import { Fragment, useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { DatePicker } from '../../components/date/DatePicker.tsx'
import { animateHeight } from '../../lib/animate-height.ts'
import { formatRange } from '../../lib/sprint-dates.ts'
import type { SprintDraft } from '../../lib/sprint-nodes.ts'
import {
  maxNewSprints,
  maxRounds,
  plannedSprints,
  roundsOf,
  roundWeeks,
  yearCount,
  type IpRhythm,
  type NewSprintsForm,
  type PlannedSprint,
} from './sprints-logic.ts'

interface NewSprintsDialogProps {
  defaults: NewSprintsForm
  // The names of the project's sprints.
  existing: string[]
  creating: boolean
  onCreate: (drafts: SprintDraft[]) => void
  onClose: () => void
}

const statusText = { new: 'new', exists: 'already exists' }
const weeksText = (weeks: number) => (weeks === 1 ? '1 week' : `${weeks} weeks`)
const daysToWeeks = (start: number, end: number) => Math.round((end - start + 1) / 7)

// A label still tied to its field for screen readers, but clicking it does nothing:
// only a click in the field itself focuses it or opens the date picker.
const FieldLabel = (props: React.ComponentProps<typeof Label>) => <Label {...props} onClick={(event) => event.preventDefault()} />

// Makes several sprints back to back, after a preview (D76). They're created in the
// project only, next to its last sprint; teams are ticked afterwards (D77). A switch at
// the top chooses sprints only, or rounds of sprints that each end on a short sprint;
// How many then counts rounds (D78).
export function NewSprintsDialog({ defaults, existing, creating, onCreate, onClose }: NewSprintsDialogProps) {
  const [form, setForm] = useState(defaults)
  // The number fields as typed, so they can be cleared while typing.
  const [countText, setCountText] = useState(String(defaults.count))
  const [roundsText, setRoundsText] = useState(String(defaults.rounds))
  const [sprintWeeksText, setWeeksText] = useState(String(defaults.weeks))
  const [everyText, setEveryText] = useState(String(defaults.rhythm.every))
  const [ipWeeksText, setIpWeeksText] = useState(String(defaults.rhythm.weeks))
  const planned = plannedSprints(form, existing)
  const rounds = form.ip ? roundsOf(planned, form) : []
  const toWrite = planned.filter((sprint) => sprint.status === 'new')
  const noName = !form.name.trim()
  const roundsMax = maxRounds(form)
  // The preview's tag for a short sprint: its name ending without marks ("_IP" gives "IP").
  const shortTag = form.rhythm.ending.replace(/[^\p{L}\p{N}]/gu, '') || 'Short'

  function submit(event: FormEvent) {
    event.preventDefault()
    if (noName || toWrite.length === 0) return
    onCreate(toWrite.map(({ name, start, end }) => ({ name, start, end })))
  }

  // The dialog opens well above the middle, a fifth of the free room above it, then
  // keeps its top there, so it grows and shrinks downwards and the switch stays put.
  // Measured without transforms, so the opening zoom doesn't shift it.
  const [top, setTop] = useState<number>()
  const pinTop = useCallback((node: HTMLDivElement | null) => {
    if (node) setTop((current) => current ?? Math.max(16, (window.innerHeight - node.offsetHeight) / 5))
  }, [])

  // The form grows and shrinks smoothly when the switch at the top changes it.
  const bodyRef = useRef<HTMLDivElement>(null)
  const heightBefore = useRef<number | undefined>(undefined)
  function setMode(ip: boolean) {
    heightBefore.current = bodyRef.current?.offsetHeight
    setForm((current) => ({ ...current, ip }))
  }
  useLayoutEffect(() => {
    const from = heightBefore.current
    heightBefore.current = undefined
    if (bodyRef.current && from !== undefined) return animateHeight(bodyRef.current, from)
  }, [form.ip])

  const setRhythm = (change: Partial<IpRhythm>) => setForm((current) => ({ ...current, rhythm: { ...current.rhythm, ...change } }))

  // Keeps what was typed, and takes it in once it's a whole number from 1.
  function setNumber(value: string, max: number, setText: (text: string) => void, apply: (number: number) => void) {
    setText(value)
    const parsed = Math.floor(Number(value))
    if (value.trim() && parsed >= 1) apply(Math.min(max, parsed))
  }

  const sprintRow = (sprint: PlannedSprint) => (
    <li key={sprint.start} className={cn('flex items-center gap-3 px-3 py-1.5', sprint.ip && 'bg-teal-500/5')}>
      <span className="w-28 truncate font-medium">{sprint.name || '—'}</span>
      <span className="tabular-nums">{formatRange(sprint.start, sprint.end)}</span>
      {sprint.ip && (
        <span className="rounded-full bg-teal-500/10 px-1.5 py-0.5 text-xs font-medium text-teal-700 dark:text-teal-400">
          {shortTag} · {weeksText(form.rhythm.weeks)}
        </span>
      )}
      <span className={cn('ml-auto text-xs text-muted-foreground', sprint.status === 'exists' && 'text-amber-600 dark:text-amber-400')}>
        {statusText[sprint.status]}
      </span>
    </li>
  )

  function fillYear() {
    const fitting = yearCount(form)
    if (form.ip) {
      setForm((current) => ({ ...current, rounds: fitting }))
      setRoundsText(String(fitting))
    } else {
      setForm((current) => ({ ...current, count: fitting }))
      setCountText(String(fitting))
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        ref={pinTop}
        className={cn('flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-lg', top !== undefined && 'translate-y-0')}
        style={top === undefined ? undefined : { top, maxHeight: `calc(100dvh - ${top}px - 1rem)` }}
      >
        <form onSubmit={submit} className="contents">
          <DialogHeader className="shrink-0">
            <DialogTitle>New sprints</DialogTitle>
          </DialogHeader>
          <Tabs className="shrink-0" value={form.ip ? 'short' : 'sprints'} onValueChange={(value) => setMode(value === 'short')}>
            <TabsList>
              <TabsTrigger value="sprints" className="cursor-pointer">
                Sprints only
              </TabsTrigger>
              <Tooltip>
                <TooltipTrigger delay={800} render={<TabsTrigger value="short" className="cursor-pointer" />}>
                  Sprints + short sprint
                </TooltipTrigger>
                <TooltipContent side="top">For example an IP, hardening or cool-down sprint.</TooltipContent>
              </Tooltip>
            </TabsList>
          </Tabs>
          {/* Clipped with a little room, so focus rings show and the growing form doesn't spill over the footer.
              When the window is short, only the preview list gives up height, so the dialog itself never scrolls. */}
          <div ref={bodyRef} className="-m-1 flex min-h-0 flex-col gap-4 overflow-hidden p-1">
            <div className="grid shrink-0 grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-2.5">
              <FieldLabel htmlFor="new-sprints-count">How many</FieldLabel>
              <div className="flex items-center gap-2">
                {form.ip ? (
                  <>
                    <Input
                      id="new-sprints-count"
                      type="number"
                      min={1}
                      max={roundsMax}
                      className="w-20"
                      value={roundsText}
                      onChange={(event) =>
                        setNumber(event.target.value, roundsMax, setRoundsText, (count) => setForm((current) => ({ ...current, rounds: count })))
                      }
                    />
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {form.rounds === 1 ? 'round' : 'rounds'} · {weeksText(roundWeeks(form))} each
                    </span>
                  </>
                ) : (
                  <>
                    <Input
                      id="new-sprints-count"
                      type="number"
                      min={1}
                      max={maxNewSprints}
                      className="w-20"
                      value={countText}
                      onChange={(event) =>
                        setNumber(event.target.value, maxNewSprints, setCountText, (count) => setForm((current) => ({ ...current, count })))
                      }
                    />
                    <span className="text-sm text-muted-foreground">sprints</span>
                  </>
                )}
                <Button type="button" variant="link" size="sm" className="cursor-pointer px-1" onClick={fillYear}>
                  Fill a year
                </Button>
              </div>
              <FieldLabel htmlFor="new-sprints-weeks">Length</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="new-sprints-weeks"
                  type="number"
                  min={1}
                  max={52}
                  className="w-20"
                  value={sprintWeeksText}
                  onChange={(event) => setNumber(event.target.value, 52, setWeeksText, (weeks) => setForm((current) => ({ ...current, weeks })))}
                />
                <span className="text-sm text-muted-foreground">weeks</span>
              </div>
              <FieldLabel htmlFor="new-sprints-first">First starts</FieldLabel>
              <DatePicker id="new-sprints-first" value={form.first} onChange={(first) => setForm((current) => ({ ...current, first }))} />
              <FieldLabel htmlFor="new-sprints-name">First name</FieldLabel>
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  id="new-sprints-name"
                  autoFocus
                  aria-invalid={noName}
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                />
              </div>
            </div>
            {form.ip && (
              <div className="grid shrink-0 animate-in grid-cols-[6rem_1fr] items-center gap-x-3 gap-y-2.5 rounded-lg border border-teal-600/30 bg-teal-500/5 p-3 duration-200 fade-in slide-in-from-top-1">
                <FieldLabel htmlFor="new-sprints-every">Each round</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id="new-sprints-every"
                    type="number"
                    min={1}
                    max={12}
                    className="w-20"
                    value={everyText}
                    onChange={(event) => setNumber(event.target.value, 12, setEveryText, (value) => setRhythm({ every: value }))}
                  />
                  <span className="text-sm text-muted-foreground">sprints, then a short sprint</span>
                </div>
                <FieldLabel htmlFor="new-sprints-ip-weeks">Length</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id="new-sprints-ip-weeks"
                    type="number"
                    min={1}
                    max={4}
                    className="w-20"
                    value={ipWeeksText}
                    onChange={(event) => setNumber(event.target.value, 4, setIpWeeksText, (weeks) => setRhythm({ weeks }))}
                  />
                  <span className="text-sm text-muted-foreground">{form.rhythm.weeks === 1 ? 'week' : 'weeks'}</span>
                </div>
                <FieldLabel htmlFor="new-sprints-ending">Name</FieldLabel>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-sm text-muted-foreground">number +</span>
                  <Input
                    id="new-sprints-ending"
                    className="w-20"
                    value={form.rhythm.ending}
                    onChange={(event) => setRhythm({ ending: event.target.value })}
                  />
                  <span className="truncate text-xs text-muted-foreground">
                    for example <span className="font-medium text-teal-700 dark:text-teal-400">{planned.find((sprint) => sprint.ip)?.name}</span>
                  </span>
                </div>
              </div>
            )}
            <div className="flex min-h-0 flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Preview</span>
              <ul className="max-h-72 min-h-0 divide-y overflow-y-auto rounded-lg border text-sm">
                {form.ip
                  ? rounds.map((round, index) => {
                      const start = round.sprints[0].start
                      const end = round.sprints.at(-1)!.end
                      return (
                        <Fragment key={start}>
                          <li className="flex items-baseline gap-2 bg-muted/50 px-3 py-1 text-xs text-muted-foreground">
                            <span className="font-medium">{round.partial ? 'Rest of the current round' : `Round ${index + (rounds[0].partial ? 0 : 1)}`}</span>
                            <span className="tabular-nums">
                              {formatRange(start, end)} · {weeksText(daysToWeeks(start, end))}
                            </span>
                          </li>
                          {round.sprints.map(sprintRow)}
                        </Fragment>
                      )
                    })
                  : planned.map(sprintRow)}
              </ul>
            </div>
          </div>
          <DialogFooter className="shrink-0">
            <DialogClose render={<Button type="button" variant="outline" className="cursor-pointer" />}>Cancel</DialogClose>
            <Button type="submit" className="cursor-pointer" disabled={creating || noName || toWrite.length === 0}>
              {creating ? 'Creating…' : toWrite.length === 1 ? 'Create 1 sprint' : `Create ${toWrite.length} sprints`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
