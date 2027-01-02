// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AzureDevOpsError, type WorkItem, type WorkItemComment } from '../../../../lib/azure-devops.ts'
import { toasts } from '../../../../lib/toasts.ts'
import { useAddComment } from '../../../../pages/backlog/item-dialog/use-comments.ts'
import { useEditItem } from '../../../../pages/backlog/item-dialog/use-edit-item.ts'

vi.mock('../../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

const author = { id: 'a', displayName: 'Jansen, Anna', uniqueName: 'anna@example.com' }
const comment = (id: number): WorkItemComment => ({ id, text: `<p>${id}</p>`, renderedText: `<p>${id}</p>`, createdDate: '2027-01-01', createdBy: author })
const item = (rev: number): WorkItem => ({ id: 1, rev, fields: { 'System.Title': 'Title' } })

const client = {
  teamKey: ['Fabrikam', 'Web'] as const,
  addComment: vi.fn(async () => comment(2)),
  workItem: vi.fn(async () => item(8)),
  updateWorkItem: vi.fn(async (_id: number, _operations: unknown) => item(9)),
}
let queryClient: QueryClient
let root: Root
let hooks: { add: ReturnType<typeof useAddComment>; edit: ReturnType<typeof useEditItem> }

function Harness() {
  const add = useAddComment(client, 1)
  const edit = useEditItem(client, 1)
  useEffect(() => {
    hooks = { add, edit }
  })
  return null
}
const run = async (action: () => void) => {
  act(action)
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
}
const shown = () => queryClient.getQueryData<{ comments: WorkItemComment[] }>(['comments', 1])?.comments.map(({ id }) => id)

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.clearAllMocks()
  queryClient = new QueryClient()
  queryClient.setQueryData(['work-item', 1], item(7))
  queryClient.setQueryData(['comments', 1], { comments: [comment(1)] })
  root = createRoot(document.createElement('div'))
  await run(() => root.render(<QueryClientProvider client={queryClient}><Harness /></QueryClientProvider>))
})
afterEach(async () => {
  await run(() => root.unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('puts the posted comment on top', async () => {
  await run(() => hooks.add.mutate('<p>2</p>'))

  expect(client.addComment).toHaveBeenCalledWith(1, '<p>2</p>')
  expect(shown()).toEqual([2, 1])
})

it('gives an edit made while posting the new rev, so it is not a conflict', async () => {
  await run(() => {
    hooks.add.mutate('<p>2</p>')
    hooks.edit.mutate({ field: 'System.Title', value: 'New' })
  })

  expect(client.updateWorkItem).toHaveBeenCalledOnce()
  expect(client.updateWorkItem.mock.calls[0][1]).toContainEqual({ op: 'test', path: '/rev', value: 8 })
})

it('says why a comment was refused, without trying again', async () => {
  const add = vi.spyOn(toasts, 'add')
  client.addComment.mockRejectedValueOnce(new AzureDevOpsError(403, 'HTTP 403', 'No permission'))
  const onSuccess = vi.fn()
  await run(() => hooks.add.mutate('<p>2</p>', { onSuccess }))

  expect(client.addComment).toHaveBeenCalledOnce()
  expect(onSuccess).not.toHaveBeenCalled()
  expect(shown()).toEqual([1])
  expect(add).toHaveBeenCalledWith({ title: 'Could not post the comment', description: 'No permission' })
})

it('warns that a broken connection may have posted it', async () => {
  const add = vi.spyOn(toasts, 'add')
  client.addComment.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await run(() => hooks.add.mutate('<p>2</p>'))

  expect(client.addComment).toHaveBeenCalledOnce()
  expect(add.mock.calls[0][0].description).toContain('may have been posted anyway')
})
