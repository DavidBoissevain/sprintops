import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { editableValue } from './inline-edit.ts'

export interface PickerOption {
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
export function Picker({
  label,
  editable,
  searchable = true,
  options,
  empty,
  triggerClassName = editableValue,
  triggerLabel,
  contentClassName = 'w-(--anchor-width)',
  onOpenChange,
  children,
}: {
  label: string
  editable: boolean
  searchable?: boolean
  options: PickerOption[]
  empty: string
  // The value's look; a card on the taskboard uses a smaller one than the dialog.
  triggerClassName?: string
  // For a value shown only as an icon.
  triggerLabel?: string
  // The list's width; by default as wide as the value it opens from.
  contentClassName?: string
  // Told when the list opens or closes, such as by the new task card, which the
  // list's focus leaves without the card being done.
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}) {
  const [open, setOpenState] = useState(false)
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  const list = useRef<HTMLDivElement>(null)
  // Stable, so it runs as the list opens and not again on every render while scrolling.
  const listRef = useCallback((element: HTMLDivElement | null) => {
    list.current = element
    centreChecked(element)
  }, [])

  return (
    <Popover open={open} onOpenChange={(next) => setOpen(next)}>
      <PopoverTrigger disabled={!editable} render={<button type="button" aria-label={triggerLabel} className={triggerClassName} />}>
        {children}
      </PopoverTrigger>
      {/* Without a search field the list takes the focus, for the arrow keys.
          In the dialog as wide as the value it opens from, so it lines up with the column. */}
      <PopoverContent align="start" initialFocus={searchable ? true : list} className={cn('gap-0 p-0', contentClassName)}>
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
