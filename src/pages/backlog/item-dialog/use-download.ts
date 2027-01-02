import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../backlog-api.ts'
import { attachmentFileKey, type Attachment } from './attachments.ts'

// The browser only needs the address until it has started saving the file.
const addressLifetime = 60_000

// Saves a file, and never opens it: a page made from a blob would run as part of the app,
// where the token is. The type keeps the browser from showing it either.
function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), addressLifetime)
}

// An image that already shows isn't loaded again.
export function useDownload(loadAttachment: (url: string) => Promise<Blob>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ url, name }: Attachment) => saveFile(queryClient.getQueryData<Blob>(attachmentFileKey(url)) ?? (await loadAttachment(url)), name),
    onError: (error, { name }) => {
      toasts.add({ title: `Could not download "${name}"`, description: reasonOf(error) })
    },
  })
}
