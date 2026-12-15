import { Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { dayOf, keyOf, type Day } from './plan-layout.ts'
import { milestoneColours, milestoneLabelMax, type Milestone } from './plan-milestones.ts'

interface MilestoneDialogProps {
  // Editing an existing milestone, or adding one on `day`.
  milestone?: Milestone
  day: Day
  planName: string
  onSave: (milestone: Milestone) => void
  onDelete?: () => void
  onClose: () => void
}

export function MilestoneDialog({ milestone, day, planName, onSave, onDelete, onClose }: MilestoneDialogProps) {
  const [label, setLabel] = useState(milestone?.label ?? '')
  const [date, setDate] = useState(keyOf(milestone?.day ?? day))
  const [color, setColor] = useState(milestone?.color ?? milestoneColours[0])
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!label.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setInvalid(true)
      return
    }
    onSave({ label: label.trim(), day: dayOf(`${date}T00:00:00Z`), color })
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{milestone ? 'Edit milestone' : 'New milestone'}</DialogTitle>
            <DialogDescription>Saved in the Delivery Plan "{planName}" in Azure DevOps.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="milestone-label">Name</Label>
            <Input
              id="milestone-label"
              autoFocus
              maxLength={milestoneLabelMax}
              aria-invalid={invalid && !label.trim()}
              value={label}
              onChange={(event) => {
                setLabel(event.target.value)
                setInvalid(false)
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="milestone-date">Date</Label>
            <Input id="milestone-date" type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Colour</span>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Colour">
              {milestoneColours.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={option === color}
                  aria-label={option}
                  onClick={() => setColor(option)}
                  className={cn('grid size-7 place-items-center rounded-full text-white', option === color && 'ring-2 ring-ring ring-offset-2 ring-offset-background')}
                  style={{ backgroundColor: option }}
                >
                  {option === color && <Check className="size-4" />}
                </button>
              ))}
            </div>
          </div>
          {invalid && <span className="text-xs text-destructive">Give the milestone a name and a date.</span>}
          <DialogFooter>
            {onDelete && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={() => {
                  onDelete()
                  onClose()
                }}
              >
                Delete
              </Button>
            )}
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
