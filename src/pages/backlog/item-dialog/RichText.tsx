import { useEffect, useMemo, useRef } from 'react'
import { cn } from '@/lib/utils'
import { sanitizeRichText, showAttachmentImage } from './rich-text.ts'

interface RichTextProps {
  html: string
  loadAttachment: (url: string) => Promise<Blob>
  className?: string
}

export function RichText({ html, loadAttachment, className }: RichTextProps) {
  const element = useRef<HTMLDivElement>(null)
  const sanitized = useMemo(() => sanitizeRichText(html), [html])

  useEffect(() => {
    const images = element.current?.querySelectorAll<HTMLImageElement>('img[data-src]') ?? []
    const cleanups = [...images].map((image) => showAttachmentImage(image, image.dataset.src ?? '', loadAttachment))
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [sanitized, loadAttachment])

  return <div ref={element} className={cn('rich-text', className)} dangerouslySetInnerHTML={{ __html: sanitized }} />
}
