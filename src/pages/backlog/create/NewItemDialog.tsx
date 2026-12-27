import { Popover } from '@base-ui/react/popover'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import type { CreateDefaults } from '../backlog-api.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { StatusIcon, TypeIcon } from '../BacklogIcons.tsx'
import { dialogFrame, Empty, Property } from '../item-dialog/DialogParts.tsx'
import { iterationLabel } from '../item-dialog/item-details.ts'
import { titleEditor } from '../item-dialog/inline-edit.ts'
import { statesQuery } from '../item-dialog/use-item-details.ts'

const hintKey = 'sprintops.new-item-hint'

function hintSeen() {
  try {
    return localStorage.getItem(hintKey) === 'seen'
  } catch {
    return false
  }
}

function markHintSeen() {
  try {
    localStorage.setItem(hintKey, 'seen')
  } catch {
    // Storage is unavailable, so the hint shows again after a reload.
  }
}

// Shown under the title the first time a new item is made, until clicked or clicked away (D63).
// The focus stays in the title, and Escape still closes the dialog.
function FirstTimeHint({ anchor, onEscape }: { anchor: RefObject<HTMLElement | null>; onEscape: () => void }) {
  const [open, setOpen] = useState(() => !hintSeen())

  function dismiss() {
    markHintSeen()
    setOpen(false)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, { reason }) => {
        if (next) return
        // Focus never enters the hint, so a focus change isn't a dismissal.
        if (reason === 'focus-out') return
        dismiss()
        if (reason === 'escape-key') onEscape()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} side="bottom" align="start" sideOffset={8} className="isolate z-50">
          <Popover.Popup
            initialFocus={false}
            finalFocus={false}
            onClick={dismiss}
            className="max-w-xs cursor-pointer rounded-md bg-foreground px-3 py-2 text-xs text-background shadow-md outline-hidden"
          >
            Press Enter to create it, or Escape to cancel.
            <Popover.Arrow className="-top-1 size-2.5 rotate-45 rounded-[2px] bg-foreground" />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export interface NewItemDraft {
  type: string
  parent?: BacklogNode
  // Instead of the team's default iteration.
  iteration?: string
}

interface NewItemDialogProps {
  draft: NewItemDraft
  defaults: CreateDefaults
  client: Pick<AzureDevOpsClient, 'workItemTypeStates' | 'teamKey'>
  creating: boolean
  onCreate: (title: string) => void
  onClose: () => void
}

// The item dialog before the item exists (D63). Only the title can be typed;
// Enter creates the item, and App then shows it in the item dialog, where the
// rest is edited in place. Escape or closing creates nothing.
export function NewItemDialog({ draft, defaults, client, creating, onCreate, onClose }: NewItemDialogProps) {
  const [title, setTitle] = useState('')
  const titleBox = useRef<HTMLTextAreaElement>(null)
  // The state Azure DevOps gives a new item is the type's first.
  const states = useQuery(statesQuery(client, draft.type))
  const firstState = states.data?.[0]?.name
  const iteration = iterationLabel(draft.iteration ?? defaults.iteration)

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Once sent, the item is made either way, so the dialog waits for it.
        if (!open && !creating) onClose()
      }}
    >
      <DialogContent showCloseButton={false} className={dialogFrame}>
        <DialogClose
          disabled={creating}
          render={<Button variant="ghost" size="icon" aria-label="Close" className="absolute top-2.5 right-2.5 z-10 text-muted-foreground" />}
        >
          <X className="size-5" />
        </DialogClose>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          <div className="contents md:block md:min-w-0 md:flex-1 md:overflow-y-auto md:px-9 md:pt-9 md:pb-6">
            <div className="order-1 px-4 pt-5 pr-12 pb-5 md:p-0 md:pb-6">
              <DialogTitle className="sr-only">New {draft.type}</DialogTitle>
              <Textarea
                ref={titleBox}
                autoFocus
                aria-label="Title"
                maxLength={255}
                rows={1}
                readOnly={creating}
                value={title}
                onChange={(event) => setTitle(event.target.value.replace(/\r?\n/g, ' '))}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  const next = title.trim()
                  if (next && !creating) onCreate(next)
                }}
                className={titleEditor}
              />
              <div className="mt-2 flex min-w-0 items-center gap-2 text-muted-foreground">
                <TypeIcon type={draft.type} />
                <span className="shrink-0">{draft.type}</span>
                {draft.parent && <span className="min-w-0 truncate">under {draft.parent.title}</span>}
                {creating && <span className="shrink-0">· Creating…</span>}
              </div>
              <FirstTimeHint anchor={titleBox} onEscape={() => !creating && onClose()} />
            </div>

            {/* As an item without a description or comments shows them. Both can be filled in once it exists. */}
            <div className="order-3 px-4 pt-5 pb-6 md:p-0">
              <div className="-mx-2 rounded-md px-2 py-1">
                <Empty>No description</Empty>
              </div>
              <h3 className="mt-7 mb-3 font-semibold">Discussion</h3>
              <Empty>No comments</Empty>
            </div>
          </div>

          {/* What the item will get; each can be changed once it exists. */}
          <dl className="order-2 flex shrink-0 flex-col gap-2 border-y bg-sidebar/40 px-4 py-4 opacity-60 md:w-80 md:border-y-0 md:border-l md:pt-12 md:pb-5">
            <Property label="State">
              {firstState && (
                <span className="flex min-w-0 items-center gap-2">
                  <StatusIcon state={firstState} />
                  <span className="truncate">{firstState}</span>
                </span>
              )}
            </Property>
            <Property label="Assignee">
              <Empty>Unassigned</Empty>
            </Property>
            <Property label="Effort">
              <span />
            </Property>
            <Property label="Iteration">{iteration ? <span className="truncate">{iteration.name}</span> : <Empty>No sprint</Empty>}</Property>
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  )
}
