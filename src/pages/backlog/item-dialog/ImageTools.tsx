import { Captions, Maximize2, Replace, Trash2, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import type { TextImage } from './image-edits.ts'

// What can be done with the selected image, for the format bar and the right-click menu.
export interface ImageActions {
  // Undefined is the image's own size.
  resize: (width: number | undefined) => void
  show: () => void
  describe: (alt: string) => void
  replace: () => void
  remove: () => void
}

export const mediumWidth = 400
const sizes = [
  { name: 'Small', width: 200 },
  { name: 'Medium', width: mediumWidth },
  { name: 'Original', width: undefined },
]

function Tool({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} className="shrink-0 text-muted-foreground" onMouseDown={(event) => event.preventDefault()} onClick={onClick}>
      <Icon />
    </Button>
  )
}

// What the image shows, for screen readers. Enter saves it.
function DescribeButton({ image, open, onOpenChange, onDescribe }: { image: TextImage; open: boolean; onOpenChange: (open: boolean) => void; onDescribe: (alt: string) => void }) {
  const [text, setText] = useState(image.alt)
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Describe" title="Describe, for screen readers" className="shrink-0 text-muted-foreground" />}>
        <Captions />
      </PopoverTrigger>
      <PopoverContent align="center" className="w-72 gap-1.5 p-2">
        <Input
          autoFocus
          aria-label="Description for screen readers"
          placeholder="What the image shows"
          value={text}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            event.stopPropagation()
            onDescribe(text.trim())
            onOpenChange(false)
          }}
        />
        <p className="px-0.5 text-xs text-muted-foreground">For screen readers. Enter saves it.</p>
      </PopoverContent>
    </Popover>
  )
}

// In the format bar, in place of the tools for text (option C in design/item-images-options.html).
export function ImageTools({
  image,
  actions,
  describing,
  onDescribing,
}: {
  image: TextImage
  actions: ImageActions
  // Also opened from the right-click menu.
  describing: boolean
  onDescribing: (open: boolean) => void
}) {
  return (
    <>
      {sizes.map(({ name, width }) => (
        <Toggle
          key={name}
          size="sm"
          pressed={image.width === width}
          onPressedChange={() => actions.resize(width)}
          onMouseDown={(event) => event.preventDefault()}
          className="shrink-0 px-1.5 text-xs text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary"
        >
          {name}
        </Toggle>
      ))}
      <Separator orientation="vertical" className="mx-1 my-2.5" />
      <Tool label="Show large" icon={Maximize2} onClick={actions.show} />
      {/* Starts from the current description each time it opens, and for each image. */}
      <DescribeButton key={`${image.pos} ${image.src} ${describing}`} image={image} open={describing} onOpenChange={onDescribing} onDescribe={actions.describe} />
      <Tool label="Replace" icon={Replace} onClick={actions.replace} />
      <Tool label="Remove" icon={Trash2} onClick={actions.remove} />
    </>
  )
}

// The same on a right-click. Opened by the editor and not with `ContextMenu`, which would also
// take the browser's own menu from the text, and with it the spelling suggestions.
export function ImageMenu({
  at,
  image,
  actions,
  onDescribe,
  onClose,
  editorElement,
}: {
  // Where the mouse is. The menu is open while this is set.
  at: { x: number; y: number } | undefined
  image: TextImage | undefined
  actions: ImageActions
  onDescribe: () => void
  onClose: () => void
  // Gets the focus back, except after an action that opens something else.
  editorElement: () => HTMLElement
}) {
  const movesFocus = useRef(false)
  const pick = (action: () => void, elsewhere = false) => () => {
    movesFocus.current = elsewhere
    action()
  }

  return (
    <DropdownMenu open={at !== undefined && image !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={at && { getBoundingClientRect: () => new DOMRect(at.x, at.y) }}
        sideOffset={2}
        className="w-52"
        finalFocus={() => {
          const elsewhere = movesFocus.current
          movesFocus.current = false
          return elsewhere ? false : editorElement()
        }}
      >
        <DropdownMenuItem onClick={pick(actions.show, true)}>
          <Maximize2 />
          Show large
        </DropdownMenuItem>
        <DropdownMenuItem onClick={pick(onDescribe, true)}>
          <Captions />
          Describe…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={pick(actions.replace)}>
          <Replace />
          Replace…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={image?.width ?? 'original'} onValueChange={(value: number | 'original') => actions.resize(value === 'original' ? undefined : value)}>
          {sizes.map(({ name, width }) => (
            <DropdownMenuRadioItem key={name} value={width ?? 'original'} closeOnClick>
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={pick(actions.remove)}>
          <Trash2 />
          Remove
          <DropdownMenuShortcut>Del</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
