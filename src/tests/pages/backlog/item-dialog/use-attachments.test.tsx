// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AzureDevOpsError, type PatchOperation, type WorkItem, type WorkItemRelation } from '../../../../lib/azure-devops.ts'
import type { UploadOptions } from '../../../../lib/azure-devops/http.ts'
import { toasts } from '../../../../lib/toasts.ts'
import { toAttachments } from '../../../../pages/backlog/item-dialog/attachments.ts'
import { useAttachments } from '../../../../pages/backlog/item-dialog/use-attachments.ts'
import { useEditItem } from '../../../../pages/backlog/item-dialog/use-edit-item.ts'

vi.mock('../../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

const address = (name: string) => `https://dev.azure.com/contoso/p/_apis/wit/attachments/${name}`

// What Azure DevOps holds. Each link that changes raises `rev`, as it does there.
let server: { rev: number; relations: WorkItemRelation[] }
const current = (): WorkItem => ({ id: 1, fields: { 'System.Title': 'Title' }, rev: server.rev, relations: [...server.relations] })
function apply(operations: PatchOperation[]) {
  for (const { op, path, value } of operations) {
    const index = Number(path.split('/')[2])
    if (op === 'test' && path.endsWith('/url') && server.relations[index].url !== value) throw new AzureDevOpsError(412, 'HTTP 412')
    if (op === 'remove') server.relations.splice(index, 1)
    if (op === 'add' && path === '/relations/-') {
      const added = value as WorkItemRelation
      server.relations.push({ ...added, url: added.url.split('?')[0] })
    }
  }
  server.rev++
  return current()
}

const client = {
  teamKey: ['Fabrikam', 'Web'] as const,
  workItem: vi.fn(async () => current()),
  updateWorkItem: vi.fn(async (_id: number, operations: PatchOperation[]) => apply(operations)),
  uploadAttachment: vi.fn(async (file: File, _options?: UploadOptions) => ({ id: file.name, url: `${address(file.name)}?fileName=${file.name}` })),
}
let queryClient: QueryClient
let root: Root
let hooks: { files: ReturnType<typeof useAttachments>; edit: ReturnType<typeof useEditItem> }

function Harness() {
  const { data } = useQuery({ queryKey: ['work-item', 1], queryFn: client.workItem, staleTime: Infinity })
  const files = useAttachments(client, 1, toAttachments(data?.relations))
  const edit = useEditItem(client, 1)
  useEffect(() => {
    hooks = { files, edit }
  })
  return null
}
const run = async (action: () => void) => {
  act(action)
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
}
const shown = () => toAttachments(queryClient.getQueryData<WorkItem>(['work-item', 1])?.relations).map(({ name }) => name)
const file = (name: string) => new File(['content'], name)
const undoOf = ({ actionProps }: Parameters<typeof toasts.add>[0]) => actionProps!.onClick as unknown as () => void
const attached = { url: address('a.txt'), name: 'a.txt', size: 1, addedOn: undefined }

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.clearAllMocks()
  server = { rev: 7, relations: [{ rel: 'AttachedFile', url: address('a.txt'), attributes: { name: 'a.txt' } }] }
  queryClient = new QueryClient()
  root = createRoot(document.createElement('div'))
  await run(() => root.render(<QueryClientProvider client={queryClient}><Harness /></QueryClientProvider>))
})
afterEach(async () => {
  await run(() => root.unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('uploads and links each file', async () => {
  await run(() => hooks.files.add([file('b.txt'), file('c.txt')]))

  expect(client.uploadAttachment).toHaveBeenCalledTimes(2)
  expect(shown().sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
  expect(hooks.files.uploads).toEqual([])
})

it('gives an edit made while linking the new rev, so it is not a conflict', async () => {
  let finish = () => {}
  client.updateWorkItem.mockImplementationOnce(async (_id, operations) => {
    await new Promise<void>((resolve) => { finish = resolve })
    return apply(operations)
  })
  await run(() => hooks.files.add([file('b.txt')]))
  await run(() => hooks.edit.mutate({ field: 'System.Title', value: 'New' }))
  await run(() => finish())

  expect(client.updateWorkItem.mock.calls[1][1]).toContainEqual({ op: 'test', path: '/rev', value: 8 })
})

it('refuses a file over the limit without sending it', async () => {
  const large = file('large.mp4')
  Object.defineProperty(large, 'size', { value: 61 * 1024 * 1024 })
  await run(() => hooks.files.add([large]))

  expect(client.uploadAttachment).not.toHaveBeenCalled()
  expect(hooks.files.uploads).toMatchObject([{ status: 'failed', error: '61 MB is over the 60 MB limit' }])
  expect(hooks.files.uploads[0].canRetry).toBeUndefined()
})

it('keeps a failed upload with its reason, and sends it again only when asked', async () => {
  client.uploadAttachment.mockRejectedValueOnce(new AzureDevOpsError(403, 'HTTP 403', 'No permission'))
  await run(() => hooks.files.add([file('b.txt')]))

  expect(client.uploadAttachment).toHaveBeenCalledOnce()
  expect(hooks.files.uploads).toMatchObject([{ status: 'failed', error: 'No permission', canRetry: true }])
  await run(() => hooks.files.retry(hooks.files.uploads[0]))
  expect(shown()).toContain('b.txt')
  expect(hooks.files.uploads).toEqual([])
})

it("doesn't link a file twice when the link landed although the connection broke off", async () => {
  client.updateWorkItem.mockImplementationOnce(async (_id, operations) => {
    apply(operations)
    throw new TypeError('Failed to fetch')
  })
  await run(() => hooks.files.add([file('b.txt')]))
  expect(hooks.files.uploads[0].error).toContain('may have been attached anyway')
  await run(() => hooks.files.retry(hooks.files.uploads[0]))

  expect(client.uploadAttachment).toHaveBeenCalledOnce()
  expect(client.updateWorkItem).toHaveBeenCalledOnce()
  expect(shown()).toEqual(['a.txt', 'b.txt'])
  expect(hooks.files.uploads).toEqual([])
})

it.each(['cancelled', 'left behind by a closed dialog'])('links nothing from an upload that is %s', async (how) => {
  client.uploadAttachment.mockImplementationOnce((_file, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')))
  }))
  const add = vi.spyOn(toasts, 'add')
  await run(() => hooks.files.add([file('b.txt')]))
  expect(hooks.files.uploading).toBe(1)
  await run(() => (how === 'cancelled' ? hooks.files.dismiss(hooks.files.uploads[0]) : root.render(null)))

  expect(client.updateWorkItem).not.toHaveBeenCalled()
  expect(add).not.toHaveBeenCalled()
  if (how === 'cancelled') expect(hooks.files.uploads).toEqual([])
})

it('removes a file, and Undo links the same file again', async () => {
  const add = vi.spyOn(toasts, 'add')
  await run(() => hooks.files.remove(attached))

  expect(shown()).toEqual([])
  expect(server.relations).toEqual([])
  await run(() => undoOf(add.mock.calls[0][0])())
  expect(shown()).toEqual(['a.txt'])
  expect(client.uploadAttachment).not.toHaveBeenCalled()
})

it('still undoes after the dialog has closed', async () => {
  const add = vi.spyOn(toasts, 'add')
  await run(() => hooks.files.remove(attached))
  await run(() => root.render(null))
  await run(() => undoOf(add.mock.calls[0][0])())

  expect(server.relations.map(({ url }) => url)).toEqual([attached.url])
})

it('puts a file back in the list when removing it fails', async () => {
  const add = vi.spyOn(toasts, 'add')
  client.updateWorkItem.mockRejectedValueOnce(new AzureDevOpsError(403, 'HTTP 403', 'No permission'))
  await run(() => hooks.files.remove(attached))

  expect(client.updateWorkItem).toHaveBeenCalledOnce()
  expect(shown()).toEqual(['a.txt'])
  expect(add).toHaveBeenCalledExactlyOnceWith({ title: 'Could not remove "a.txt"', description: 'No permission Reloading to show what was saved.' })
})
