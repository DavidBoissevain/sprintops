import { dropTargetForExternal, monitorForExternal } from '@atlaskit/pragmatic-drag-and-drop/external/adapter'
import { containsFiles, getFiles } from '@atlaskit/pragmatic-drag-and-drop/external/file'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { preventUnhandled } from '@atlaskit/pragmatic-drag-and-drop/prevent-unhandled'
import { Upload } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// Takes files dropped anywhere on the element it's placed in, and covers it while they're held over it.
export function FileDrop({ onFiles }: { onFiles: (files: File[]) => void }) {
  const cover = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const drop = useEffectEvent(onFiles)

  useEffect(() => {
    const element = cover.current?.parentElement
    if (!element) return undefined
    return combine(
      dropTargetForExternal({
        element,
        canDrop: containsFiles,
        getDropEffect: () => 'copy',
        onDragEnter: () => setOver(true),
        onDragLeave: () => setOver(false),
        onDrop: ({ source }) => {
          setOver(false)
          const files = getFiles({ source })
          if (files.length > 0) drop(files)
        },
      }),
      // Dropped beside it, a file would otherwise open in the browser, in place of the app.
      monitorForExternal({
        canMonitor: containsFiles,
        onDragStart: () => preventUnhandled.start(),
        onDrop: () => preventUnhandled.stop(),
      }),
      () => preventUnhandled.stop(),
    )
  }, [])

  return (
    <div
      ref={cover}
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 z-20 place-items-center rounded-[inherit] bg-popover/70 ring-2 ring-primary ring-inset', over ? 'grid' : 'hidden')}
    >
      <span className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-foreground">
        <Upload className="size-4" />
        Drop to attach
      </span>
    </div>
  )
}
