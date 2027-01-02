import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { attachmentFileKey, type Attachment } from './attachments.ts'

type LoadImage = (src: string) => Promise<Blob>

// An image embedded in the text. Not with `fetch`, which the CSP blocks for "data:".
function embeddedImage(src: string) {
  const comma = src.indexOf(',')
  const head = src.slice(0, comma)
  const body = decodeURIComponent(src.slice(comma + 1))
  const bytes = /;base64$/i.test(head) ? atob(body) : body
  return new Blob([Uint8Array.from(bytes, (char) => char.charCodeAt(0))], { type: /^data:([^;,]+)/i.exec(head)?.[1] })
}

// Any image in a text, also an embedded one.
export const loadTextImage = async (src: string, loadAttachment: LoadImage) => (src.startsWith('data:') ? embeddedImage(src) : loadAttachment(src))

// Keeps what it loads, in the cache the attachments use. So an image shows at once after a
// save, and large.
export function useCachedImages(load: LoadImage): LoadImage {
  const queryClient = useQueryClient()
  return useCallback((src) => queryClient.fetchQuery({ queryKey: attachmentFileKey(src), queryFn: () => load(src), staleTime: Infinity }), [queryClient, load])
}

function fileNameOf(src: string) {
  try {
    return new URL(src).searchParams.get('fileName')
  } catch {
    return undefined
  }
}

// The images of a text, for `ImageViewer`, each once.
export function toViewerImages(images: { src: string; alt: string; name?: string }[]): Attachment[] {
  const unique = new Map(images.map((image) => [image.src, image]))
  return [...unique.values()].map(({ src, alt, name }) => ({ url: src, name: name || fileNameOf(src) || alt || 'Image', size: undefined, addedOn: undefined }))
}
