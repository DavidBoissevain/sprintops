import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PersonName } from '../../components/person/Person.tsx'
import { TypeIcon } from '../backlog/BacklogIcons.tsx'
import type { BoardItem } from './taskboard-logic.ts'

interface DoTasksDialogProps {
  // The backlog items in the sprint without a "do" task.
  items: BoardItem[]
  sprintName: string
  onCreate: (items: BoardItem[]) => void
  onClose: () => void
}

// Lists the backlog items that get a "do" task, all ticked. Each task is assigned like
// its item and gets the item's effort as remaining work.
export function DoTasksDialog({ items, sprintName, onCreate, onClose }: DoTasksDialogProps) {
  const [ticked, setTicked] = useState(() => new Set(items.map((item) => item.id)))
  const chosen = items.filter((item) => ticked.has(item.id))
  const all = chosen.length === items.length

  function tick(id: number, on: boolean) {
    setTicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Make "do" tasks</DialogTitle>
          <DialogDescription>
            {items.length === 1 ? 'This backlog item' : `These ${items.length} backlog items`} in {sprintName} have no "do" task yet. Each gets one, assigned like the
            item, with its effort as remaining work.
          </DialogDescription>
        </DialogHeader>
        <label className="flex shrink-0 cursor-pointer items-center gap-2.5 px-1 text-sm text-muted-foreground">
          <Checkbox
            checked={all}
            indeterminate={!all && chosen.length > 0}
            onCheckedChange={(on) => setTicked(on ? new Set(items.map((item) => item.id)) : new Set())}
            className="cursor-pointer"
          />
          {all ? 'Untick all' : 'Tick all'}
        </label>
        <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                <Checkbox checked={ticked.has(item.id)} onCheckedChange={(on) => tick(item.id, on)} className="cursor-pointer" />
                <TypeIcon type={item.type} />
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.id}</span>
                <span className="min-w-0 flex-1 truncate" title={item.title}>
                  {item.title}
                </span>
                {item.assignedTo ? (
                  <PersonName name={item.assignedTo.displayName} imageUrl={item.assignedTo.imageUrl} className="max-w-32 shrink-0 text-xs text-muted-foreground" />
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">Unassigned</span>
                )}
                <span className="w-14 shrink-0 text-right text-xs tabular-nums" title="Remaining work for the new task">
                  {item.effort !== undefined ? `${item.effort}h` : <span className="text-muted-foreground">no hours</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter className="shrink-0">
          <DialogClose render={<Button type="button" variant="outline" className="cursor-pointer" />}>Cancel</DialogClose>
          <Button
            type="button"
            className="cursor-pointer"
            disabled={!chosen.length}
            onClick={() => {
              onCreate(chosen)
              onClose()
            }}
          >
            {chosen.length === 1 ? 'Make 1 "do" task' : `Make ${chosen.length} "do" tasks`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
