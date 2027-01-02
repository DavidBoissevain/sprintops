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
const comment = (id: number, renderedText: string): WorkItemComment => ({ id, renderedText, createdDate: '2027-01-01', createdBy: bram })

let saved: WorkItemComment[]
const addComment = vi.fn(async (_id: number, html: string) => {
  const added = comment(saved.length + 1, html)
  saved = [added, ...saved]
  return added
})
const client: ItemClient = {
  teamKey: ['Fabrikam', 'Web'],
  workItem: async () => ({ id: 1, rev: 1, fields: { 'System.Title': 'Title', 'System.WorkItemType': 'Bug', 'System.State': 'New', 'System.AssignedTo': anna, 'System.IterationPath': 'Fabrikam' } }),
  comments: async () => ({ comments: saved }),
  addComment,
  iterations: async () => ({ value: [] }) as unknown as Awaited<ReturnType<ItemClient['iterations']>>,
  workItemTypeStates: async () => ({ value: [] }),
  updateWorkItem: vi.fn(),
  attachment: vi.fn(),
  uploadAttachment: vi.fn(),
  connectionData: async () => ({ authenticatedUser: { id: 'a', providerDisplayName: 'Jansen, Anna' } }),
  picture: async () => undefined,
}
const onClose = vi.fn()
let root: Root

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
  saved = [comment(1, '<p>First</p>')]
  vi.clearAllMocks()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  const item: BacklogItem = { id: 1, title: 'Title', type: 'Bug', state: 'New', fields: {} }
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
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
  expect(discussion()).toEqual(['Hi @Anna Jansen ', 'First'])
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
  expect(discussion()).toEqual(['First'])
})
