import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { reasonOf } from '../backlog-api.ts'

// The bitmap types the app shows. SVG isn't one: it can hold scripts.
const imageType = /^image\/(png|jpeg|gif|webp|bmp|avif)$/
export const isImageType = (type: string) => imageType.test(type)

interface ImageUpload {
  file: File
  status: 'uploading' | 'done' | 'failed'
  url?: string
  error?: string
}

export type ImageUploads = ReturnType<typeof createImageUploads>

// Unique in the page, as a loaded image is cached by its key.
let nextKey = 1

// The images added in one editor. In the text, an image keeps its key, such as "upload:3", as
// its address until it's saved. So an upload never changes the text, and Ctrl+Z only undoes
// what someone did. Nothing is retried by itself (D35).
export function createImageUploads(upload: AzureDevOpsClient['uploadAttachment'], onUploaded?: (url: string, file: File) => void) {
  const images = new Map<string, ImageUpload>()
  const running = new Map<string, AbortController>()
  const listeners = new Set<() => void>()
  let version = 0

  function change(key: string, changes: Partial<ImageUpload>) {
    images.set(key, { ...images.get(key)!, ...changes })
    version++
    listeners.forEach((listener) => listener())
  }

  async function run(key: string) {
    const controller = new AbortController()
    running.set(key, controller)
    try {
      const { file } = images.get(key)!
      const { url } = await upload(file, { signal: controller.signal })
      onUploaded?.(url, file)
      change(key, { status: 'done', url })
    } catch (error) {
      if (!controller.signal.aborted) change(key, { status: 'failed', error: error instanceof TypeError ? 'The connection broke off' : reasonOf(error) })
    } finally {
      running.delete(key)
    }
  }

  return {
    add: (file: File) => {
      const key = `upload:${nextKey++}`
      images.set(key, { file, status: 'uploading' })
      void run(key)
      return key
    },
    retry: (key: string) => {
      if (images.get(key)?.status !== 'failed') return
      change(key, { status: 'uploading', error: undefined })
      void run(key)
    },
    get: (key: string) => images.get(key),
    // The address to save. Undefined for an image that isn't in Azure DevOps.
    urlOf: (src: string) => (src.startsWith('upload:') ? images.get(src)?.url : src),
    abortAll: () => running.forEach((controller) => controller.abort()),
    // For `useSyncExternalStore`.
    version: () => version,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}
