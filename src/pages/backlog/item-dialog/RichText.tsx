import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { cn } from '@/lib/utils'
import { ImageViewer } from './ImageViewer.tsx'
import { sanitizeRichText, showAttachmentImage } from './rich-text.ts'
import { loadTextImage, toViewerImages, useCachedImages } from './text-images.ts'

interface RichTextProps {
  html: string
  loadAttachment: (url: string) => Promise<Blob>
  className?: string
}

const addressOf = (image: HTMLImageElement) => image.dataset.src ?? image.getAttribute('src') ?? ''

// A click on an image shows it large, except in a link, which opens.
export function RichText({ html, loadAttachment, className }: RichTextProps) {
  const element = useRef<HTMLDivElement>(null)
  const sanitized = useMemo(() => sanitizeRichText(html), [html])
  const loadImage = useCachedImages(loadAttachment)
  const [viewing, setViewing] = useState<{ images: { src: string; alt: string }[]; url: string }>()

  useEffect(() => {
    const images = [...(element.current?.querySelectorAll('img') ?? [])]
    for (const image of images) {
      if (image.closest('a[href]')) continue
      image.tabIndex = 0
      image.setAttribute('role', 'button')
      image.setAttribute('aria-label', `Show image large: ${image.alt || 'no description'}`)
    }
    const cleanups = images.filter((image) => image.dataset.src).map((image) => showAttachmentImage(image, image.dataset.src!, loadImage))
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [sanitized, loadImage])

  function show(event: MouseEvent | KeyboardEvent) {
    const image = (event.target as Element).closest<HTMLImageElement>('img[role=button]')
    if (!image || !element.current) return
    // The description around it would open its editor.
    event.stopPropagation()
    event.preventDefault()
    // An embedded image's `src` is its address. A loaded one's is a blob, so that has `data-src`.
    const images = [...element.current.querySelectorAll('img')].map((each) => ({ src: addressOf(each), alt: each.alt })).filter(({ src }) => src)
    setViewing({ images, url: addressOf(image) })
  }

  return (
    <>
      <div
        ref={element}
        className={cn('rich-text', className)}
        onClick={show}
        onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && show(event)}
        dangerouslySetInnerHTML={{ __html: sanitized }}
      />
      {viewing && (
        <ImageViewer
          images={toViewerImages(viewing.images)}
          url={viewing.url}
          loadAttachment={(src) => loadTextImage(src, loadAttachment)}
          onView={(url) => setViewing(url === undefined ? undefined : { ...viewing, url })}
        />
      )}
    </>
  )
}
