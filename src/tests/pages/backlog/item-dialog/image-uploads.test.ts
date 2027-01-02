import { expect, it, vi } from 'vitest'
import { AzureDevOpsError } from '../../../../lib/azure-devops.ts'
import { createImageUploads, isImageType } from '../../../../pages/backlog/item-dialog/image-uploads.ts'

const file = new File(['bytes'], 'plan.png', { type: 'image/png' })
const settle = () => new Promise((resolve) => setTimeout(resolve))
const uploaded = { id: 'a', url: 'https://dev.azure.com/contoso/p/_apis/wit/attachments/a?fileName=plan.png' }

it('gives an image its address once it has been uploaded', async () => {
  const onUploaded = vi.fn()
  const uploads = createImageUploads(async () => uploaded, onUploaded)
  const listener = vi.fn()
  uploads.subscribe(listener)
  const key = uploads.add(file)
  expect(uploads.get(key)).toMatchObject({ status: 'uploading', file })
  expect(uploads.urlOf(key)).toBeUndefined()

  await settle()
  expect(uploads.get(key)?.status).toBe('done')
  expect(uploads.urlOf(key)).toBe(uploaded.url)
  expect(onUploaded).toHaveBeenCalledExactlyOnceWith(uploaded.url, file)
  expect(listener).toHaveBeenCalledOnce()
})

it('says why an upload failed, and only tries again when asked', async () => {
  const upload = vi.fn().mockRejectedValueOnce(new TypeError('x')).mockRejectedValueOnce(new AzureDevOpsError(400, 'HTTP 400', 'Too large')).mockResolvedValue(uploaded)
  const uploads = createImageUploads(upload)
  const key = uploads.add(file)
  await settle()
  expect(uploads.get(key)).toMatchObject({ status: 'failed', error: 'The connection broke off' })
  expect(upload).toHaveBeenCalledOnce()

  uploads.retry(key)
  await settle()
  expect(uploads.get(key)?.error).toContain('Too large')
  uploads.retry(key)
  await settle()
  expect(uploads.urlOf(key)).toBe(uploaded.url)
  // Nothing to try again.
  uploads.retry(key)
  expect(upload).toHaveBeenCalledTimes(3)
})

it('cancels what is still uploading when the editor closes', async () => {
  let signal: AbortSignal | undefined
  const uploads = createImageUploads((_file, options) => {
    signal = options?.signal
    return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))))
  })
  const key = uploads.add(file)
  uploads.abortAll()
  await settle()

  expect(signal?.aborted).toBe(true)
  expect(uploads.get(key)?.status).toBe('uploading')
})

it('never gives two images the same key, also not in two editors', () => {
  const upload = () => new Promise<never>(() => undefined)
  const keys = [createImageUploads(upload), createImageUploads(upload)].flatMap((uploads) => [uploads.add(file), uploads.add(file)])

  expect(new Set(keys).size).toBe(4)
})

it('takes bitmaps only, and no SVG', () => {
  expect(['image/png', 'image/jpeg', 'image/webp'].every(isImageType)).toBe(true)
  expect(['image/svg+xml', 'text/html', 'application/pdf', ''].some(isImageType)).toBe(false)
})
