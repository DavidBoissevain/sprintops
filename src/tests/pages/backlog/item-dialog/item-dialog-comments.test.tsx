// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Editor } from '@tiptap/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { WorkItemComment } from '../../../../lib/azure-devops.ts'
import type { BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'
import type { ItemClient } from '../../../../pages/backlog/item-dialog/item-details.ts'
import { ItemDialog } from '../../../../pages/backlog/item-dialog/ItemDialog.tsx'

vi.mock('../../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

const anna = { id: 'a', displayName: 'Jansen, Anna', uniqueName: 'anna@example.com' }
const bram = { id: 'b', displayName: 'Bakker, Bram', uniqueName: 'bram@example.com' }
const comment = (id: number, html: string, createdBy = bram): WorkItemComment => ({ id, text: html, renderedText: html, createdDate: '2027-01-01', createdBy })

let saved: WorkItemComment[]
const addComment = vi.fn(async (_id: number, html: string) => {
  const added = comment(saved.length + 1, html)
  saved = [added, ...saved]
  return added
})
const updateComment = vi.fn(async (_id: number, commentId: number, html: string) => {
  const edited = comment(commentId, html, anna)
  saved = saved.map((each) => (each.id === commentId ? edited : each))
  return edited
})
const deleteComment = vi.fn(async (_id: number, commentId: number) => {
  saved = saved.filter(({ id }) => id !== commentId)
})
const attachment = vi.fn(async (_url: string) => new Blob(['x']))
let rev = 1
const updateWorkItem = vi.fn<ItemClient['updateWorkItem']>()
const client: ItemClient = {
  teamKey: ['Fabrikam', 'Web'],
  workItem: async () => ({ id: 1, rev, fields: { 'System.Title': 'Title', 'System.WorkItemType': 'Bug', 'System.State': 'New', 'System.AssignedTo': anna, 'System.IterationPath': 'Fabrikam' } }),
  comments: async () => ({ comments: saved }),
  addComment,
  updateComment,
  deleteComment,
  iterations: async () => ({ value: [] }) as unknown as Awaited<ReturnType<ItemClient['iterations']>>,
  workItemTypeStates: async () => ({ value: [] }),
  updateWorkItem,
  attachment,
  uploadAttachment: vi.fn(),
  connectionData: async () => ({ authenticatedUser: { id: 'a', providerDisplayName: 'Jansen, Anna' } }),
  picture: async () => undefined,
}
const onClose = vi.fn()
let root: Root
let queryClient: QueryClient

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)))
const button = (name: string) => [...document.querySelectorAll('button')].find((element) => element.textContent === name || element.getAttribute('aria-label') === name)
const editor = () => document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')
async function click(name: string) {
  await act(async () => button(name)!.click())
  await settle()
}
async function type(text: string) {
  await act(async () => {
    for (const char of text) editor()!.editor.view.dispatch(editor()!.editor.state.tr.insertText(char))
  })
}
const discussion = () => [...document.querySelectorAll('ol li .rich-text')].map((element) => element.textContent)

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  // jsdom has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  Element.prototype.scrollIntoView = () => undefined
  document.elementFromPoint = () => null
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined })
  saved = [comment(2, '<p>Mine</p>', anna), comment(1, '<p>First</p>')]
  rev = 1
  queryClient = new QueryClient()
  vi.clearAllMocks()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  const item: BacklogItem = { id: 1, title: 'Title', type: 'Bug', state: 'New', fields: {} }
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ItemDialog item={item} client={client} effortField="Effort" tree={[]} onClose={onClose} />
      </QueryClientProvider>,
    ),
  )
  await settle()
  // Loaded once up front, as the editor is lazy.
  await import('../../../../pages/backlog/item-dialog/RichTextEditor.tsx')
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('posts a comment that mentions the assignee, on top of the others', async () => {
  await click('Add a comment…')
  await type('Hi @')
  expect([...document.querySelectorAll('[role=option]')].map((option) => option.textContent)).toEqual([expect.stringContaining('Anna Jansen'), expect.stringContaining('Bram Bakker')])
  await type('an')
  await act(async () => void editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
  await click('Comment')

  expect(addComment).toHaveBeenCalledExactlyOnceWith(1, '<p>Hi <a href="#" data-vss-mention="version:2.0,a">@Anna Jansen</a> </p>')
  expect(discussion()).toEqual(['Hi @Anna Jansen ', 'Mine', 'First'])
  expect(editor()).toBeNull()
  expect(button('Add a comment…')).toBeDefined()
})

it('asks before closing with an unposted comment', async () => {
  await click('Add a comment…')
  await type('Draft')
  await click('Close')

  expect(onClose).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain("Your comment hasn't been posted.")
  await click('Discard')
  expect(onClose).toHaveBeenCalledOnce()
})

it('closes right away after a cancelled comment', async () => {
  await click('Add a comment…')
  await type('Draft')
  await click('Cancel')
  await click('Close')

  expect(onClose).toHaveBeenCalledOnce()
})

it('keeps the text when posting fails', async () => {
  addComment.mockRejectedValueOnce(new Error('No'))
  await click('Add a comment…')
  await type('Draft')
  await click('Comment')

  expect(editor()?.textContent).toBe('Draft')
  expect(button('Comment')).toHaveProperty('disabled', false)
  expect(discussion()).toEqual(['Mine', 'First'])
})

it('offers to edit and delete only your own comments', () => {
  const rows = [...document.querySelectorAll('ol > li')]

  expect(rows.map((row) => row.querySelectorAll('button').length)).toEqual([2, 0])
})

it('edits a comment, and the next edit of the item knows its new rev', async () => {
  updateComment.mockImplementationOnce(async (_id, commentId, html) => {
    rev = 2
    saved = saved.map((each) => (each.id === commentId ? comment(commentId, html, anna) : each))
    return saved[0]
  })
  await click('Edit comment')
  await type('My ')
  await click('Save')

  expect(updateComment).toHaveBeenCalledExactlyOnceWith(1, 2, '<p>MineMy </p>')
  expect(editor()).toBeNull()
  expect(discussion()).toEqual(['MineMy ', 'First'])
  expect(queryClient.getQueryData(['work-item', 1])).toMatchObject({ rev: 2 })
})

it('keeps a comment open when saving it fails, and asks before closing', async () => {
  updateComment.mockRejectedValueOnce(new Error('No'))
  await click('Edit comment')
  await type('My ')
  await click('Save')
  expect(editor()?.textContent).toBe('MineMy ')

  await click('Close')
  expect(onClose).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain("Your changes to a comment haven't been saved.")
})

it('warns before it replaces a change made in Azure DevOps', async () => {
  await click('Edit comment')
  await type('My ')
  saved = [comment(2, '<p>Theirs</p>', anna), saved[1]]
  await act(async () => void queryClient.invalidateQueries({ queryKey: ['comments', 1] }))
  await settle()
  await click('Save')
  expect(updateComment).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('This comment was changed in Azure DevOps')

  await click('Save')
  expect(updateComment).toHaveBeenCalledOnce()
})

it('deletes a comment only after asking', async () => {
  await click('Delete comment')
  expect(deleteComment).not.toHaveBeenCalled()
  await click('Delete')

  expect(deleteComment).toHaveBeenCalledExactlyOnceWith(1, 2)
  expect(discussion()).toEqual(['First'])
})

it('shows the images of an HTML comment, whose address Azure DevOps leaves out of `renderedText`', async () => {
  const url = 'https://dev.azure.com/contoso/p/_apis/wit/attachments/1?fileName=plan.png'
  saved = [{ ...comment(3, `<img src="${url}" alt="x">`), format: 'html', renderedText: '<img src="\u0006/1?fileName=plan.png">' }]
  await act(async () => void queryClient.invalidateQueries({ queryKey: ['comments', 1] }))
  await settle()
  expect(attachment).toHaveBeenCalledExactlyOnceWith(url)

  await act(async () => document.querySelector<HTMLElement>('ol img')!.click())
  await settle()
  expect(document.querySelector('[title="plan.png"]')).not.toBeNull()
  expect(document.body.textContent).toContain('1 of 1')
})
