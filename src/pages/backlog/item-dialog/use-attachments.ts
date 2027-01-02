import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { retryOnReset, type WorkItem } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../backlog-api.ts'
import { isLinked, linkPatch, refusalOf, unlinkPatch, withoutLink, type Attachment } from './attachments.ts'
import type { ItemClient } from './item-details.ts'

const undoTimeout = 10_000

// A file on its way to the item, or one that didn't make it.
export interface Upload {
  id: number
  file: File
  status: 'uploading' | 'linking' | 'failed'
  // How much has been sent, from 0 to 1.
  progress: number
  error?: string
  canRetry?: boolean
}

type AttachmentClient = Pick<ItemClient, 'uploadAttachment' | 'updateWorkItem' | 'workItem'>

// Adding takes two writes: the file itself, then its link on the item. Files upload side
// by side, so a large one doesn't hold up the item's other edits. The links wait their turn
// among those edits and pass the new `rev` on (D54, D109). Nothing is retried by itself (D35).
export function useAttachments(client: AttachmentClient, id: number, attachments: Attachment[] = []) {
  const queryClient = useQueryClient()
  const itemKey = ['work-item', id]
  const [uploads, setUploads] = useState<Upload[]>([])
  const nextId = useRef(1)
  const running = useRef(new Map<number, AbortController>())
  // Where a file went that is uploaded but not linked yet, so trying again only links it.
  const uploaded = useRef(new Map<number, string>())

  // Closing the dialog cancels what is still uploading.
  useEffect(() => {
    const controllers = running.current
    return () => controllers.forEach((controller) => controller.abort())
  }, [])

  const change = (uploadId: number, changes: Partial<Upload>) =>
    setUploads((current) => current.map((upload) => (upload.id === uploadId ? { ...upload, ...changes } : upload)))
  const drop = (uploadId: number) => setUploads((current) => current.filter((upload) => upload.id !== uploadId))

  // Shared with `useEditItem` and `useAddComment`.
  const queue = {
    mutationKey: ['edit-item', id],
    scope: { id: `edit-item-${id}` },
    // Only the files and the new `rev`, so an edit still waiting keeps its value on screen.
    onSuccess: async ({ rev, relations }: WorkItem) => {
      await queryClient.cancelQueries({ queryKey: itemKey })
      queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && { ...workItem, rev, relations })
    },
    // Not waited for, so the row doesn't stay busy during the reload.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['edit-item', id] }) > 1) return
      void queryClient.invalidateQueries({ queryKey: itemKey })
      // For the Changed column.
      void queryClient.invalidateQueries({ queryKey: ['backlog'] })
    },
  }
  const readItem = () => retryOnReset(() => client.workItem(id))

  const link = useMutation({
    ...queue,
    // `mayExist` after a try that broke off, which may have linked the file after all.
    mutationFn: async ({ url, name, mayExist }: { url: string; name: string; mayExist: boolean }) => {
      if (mayExist) {
        const workItem = await readItem()
        if (isLinked(workItem.relations, url)) return workItem
      }
      return client.updateWorkItem(id, linkPatch(url, name))
    },
  })

  const unlink = useMutation({
    ...queue,
    mutationFn: async ({ url }: Attachment) => {
      const workItem = await readItem()
      const operations = unlinkPatch(workItem.relations, url)
      return operations ? client.updateWorkItem(id, operations) : workItem
    },
    onMutate: async ({ url }) => {
      await queryClient.cancelQueries({ queryKey: itemKey })
      queryClient.setQueryData<WorkItem>(itemKey, (workItem) => workItem && { ...workItem, relations: withoutLink(workItem.relations, url) })
    },
    onError: (error, { name }) => {
      toasts.add({ title: `Could not remove "${name}"`, description: `${reasonOf(error)} Reloading to show what was saved.` })
    },
  })

  async function run({ id: uploadId, file }: Upload) {
    const controller = new AbortController()
    const { signal } = controller
    running.current.set(uploadId, controller)
    let url = uploaded.current.get(uploadId)
    const mayExist = url !== undefined
    try {
      if (!url) {
        url = (await client.uploadAttachment(file, { signal, onProgress: (progress) => change(uploadId, { progress }) })).url
        if (signal.aborted) return
        uploaded.current.set(uploadId, url)
      }
      change(uploadId, { status: 'linking' })
      await link.mutateAsync({ url, name: file.name, mayExist })
      uploaded.current.delete(uploadId)
      drop(uploadId)
    } catch (error) {
      const wasLinking = uploaded.current.has(uploadId)
      if (signal.aborted && !wasLinking) return
      // A broken connection, or a folder, reaches us as a TypeError.
      const reason = !(error instanceof TypeError)
        ? reasonOf(error)
        : wasLinking
          ? 'The connection broke off, so it may have been attached anyway'
          : "Could not send it. Check your connection, and that it isn't a folder"
      // The dialog has closed, so its row can't tell.
      if (signal.aborted) toasts.add({ title: `Could not attach "${file.name}"`, description: reason })
      else change(uploadId, { status: 'failed', error: reason, canRetry: true })
    } finally {
      running.current.delete(uploadId)
    }
  }

  function add(files: File[]) {
    let count = attachments.length + uploads.filter(({ status }) => status !== 'failed').length
    const added = files.map((file): Upload => {
      const error = refusalOf(file.size, count)
      if (!error) count++
      return { id: nextId.current++, file, progress: 0, ...(error ? { status: 'failed', error } : { status: 'uploading' }) }
    })
    setUploads((current) => [...added, ...current])
    for (const upload of added) if (upload.status === 'uploading') void run(upload)
  }

  function retry(upload: Upload) {
    change(upload.id, { status: 'uploading', progress: 0, error: undefined })
    void run(upload)
  }

  // Cancels a running upload, or clears a failed one.
  function dismiss({ id: uploadId }: Upload) {
    running.current.get(uploadId)?.abort()
    uploaded.current.delete(uploadId)
    drop(uploadId)
  }

  // The file itself stays in Azure DevOps, so Undo only links it again.
  function remove(attachment: Attachment) {
    const { url, name } = attachment
    const toastId = `removed-${url}`
    const undo = () => {
      toasts.close(toastId)
      link.mutateAsync({ url, name, mayExist: true }).catch((error: unknown) => {
        toasts.add({ title: `Could not put "${name}" back`, description: reasonOf(error) })
      })
    }
    unlink.mutateAsync(attachment).then(
      () => toasts.add({ id: toastId, title: 'Attachment removed', description: name, timeout: undoTimeout, actionProps: { children: 'Undo', onClick: undo } }),
      () => {
        // `onError` has told.
      },
    )
  }

  return { uploads, add, retry, dismiss, remove, uploading: uploads.filter(({ status }) => status === 'uploading').length }
}
