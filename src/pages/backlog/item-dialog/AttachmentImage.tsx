import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { attachmentFileKey } from './attachments.ts'

// Loads an attached image with the token and shows it as a blob. The file is cached, so
// the large view opens with what the list already loaded. `loading` and `failed` show in
// its place, also for a file that turns out not to be an image.
export function AttachmentImage({
  url,
  alt,
  loadAttachment,
  loading,
  failed,
  className,
}: {
  url: string
  alt: string
  loadAttachment: (url: string) => Promise<Blob>
  loading: ReactNode
  failed: ReactNode
  className?: string
}) {
  const image = useRef<HTMLImageElement>(null)
  const [shown, setShown] = useState<'no' | 'yes' | 'broken'>('no')
  const { data: blob, isError } = useQuery({ queryKey: attachmentFileKey(url), queryFn: () => loadAttachment(url), staleTime: Infinity })

  useEffect(() => {
    if (!blob || !image.current) return undefined
    const objectUrl = URL.createObjectURL(blob)
    image.current.src = objectUrl
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  if (isError || shown === 'broken') return failed
  return (
    <>
      {shown === 'no' && loading}
      <img ref={image} alt={alt} onLoad={() => setShown('yes')} onError={() => setShown('broken')} className={cn(className, shown === 'no' && 'hidden')} />
    </>
  )
}
