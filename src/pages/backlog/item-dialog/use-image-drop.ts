import { dropTargetForExternal } from '@atlaskit/pragmatic-drag-and-drop/external/adapter'
import { containsFiles, getFiles } from '@atlaskit/pragmatic-drag-and-drop/external/file'
import { useEffect, useEffectEvent, useState, type RefObject } from 'react'
import { isImageType } from './image-uploads.ts'

interface Place {
  element: Element
}
// A file held over a text is also over the dialog around it. Only the innermost takes it.
export const isInnermost = ({ location, self }: { location: { current: { dropTargets: Place[] } }; self: Place }) =>
  location.current.dropTargets[0]?.element === self.element

export const holdsImage = (items: Iterable<Pick<DataTransferItem, 'kind' | 'type'>>) => [...items].some(({ kind, type }) => kind === 'file' && isImageType(type))

export interface ImageDrop {
  images: File[]
  point: { x: number; y: number }
}

// Takes the images dropped on a text. Files of another kind dropped with them go to
// `onFiles`, and without an image the drop is the dialog's. Returns whether an image is held over it.
export function useImageDrop(
  ref: RefObject<HTMLElement | null>,
  { enabled = true, onImages, onFiles }: { enabled?: boolean; onImages: (drop: ImageDrop) => void; onFiles: (files: File[]) => void },
) {
  const [over, setOver] = useState(false)
  const drop = useEffectEvent((files: File[], point: ImageDrop['point']) => {
    const images = files.filter(({ type }) => isImageType(type))
    const others = files.filter(({ type }) => !isImageType(type))
    if (images.length > 0) onImages({ images, point })
    if (others.length > 0) onFiles(others)
  })

  useEffect(() => {
    if (!enabled || !ref.current) return undefined
    const stop = dropTargetForExternal({
      element: ref.current,
      canDrop: ({ source }) => containsFiles({ source }) && holdsImage(source.items),
      getDropEffect: () => 'copy',
      onDropTargetChange: (args) => setOver(isInnermost(args)),
      onDragLeave: () => setOver(false),
      onDrop: (args) => {
        setOver(false)
        if (!isInnermost(args)) return
        const { clientX, clientY } = args.location.current.input
        drop(getFiles({ source: args.source }), { x: clientX, y: clientY })
      },
    })
    return () => {
      stop()
      setOver(false)
    }
  }, [enabled, ref])

  return over
}
