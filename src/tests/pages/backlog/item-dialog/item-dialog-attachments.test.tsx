// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { WorkItemRelation } from '../../../../lib/azure-devops.ts'
import type { BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'
import type { ItemClient } from '../../../../pages/backlog/item-dialog/item-details.ts'
import { ItemDialog } from '../../../../pages/backlog/item-dialog/ItemDialog.tsx'

vi.mock('../../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

const attached = (name: string, day: number): WorkItemRelation => ({
  rel: 'AttachedFile',
  url: `https://dev.azure.com/contoso/p/_apis/wit/attachments/${day}`,
  attributes: { name, resourceSize: 2048, authorizedDate: `2026-12-0${day}T10:00:00Z` },
})
let relations: WorkItemRelation[] | undefined
const attachment = vi.fn(async (_url: string) => new Blob(['bytes'], { type: 'text/html' }))
const uploadAttachment = vi.fn<ItemClient['uploadAttachment']>(() => new Promise(() => undefined))
const client: ItemClient = {
  teamKey: ['Fabrikam', 'Web'],
  workItem: async () => ({ id: 1, rev: 1, fields: { 'System.Title': 'Title', 'System.WorkItemType': 'Bug', 'System.State': 'New', 'System.IterationPath': 'Fabrikam' }, relations }),
  comments: async () => ({ comments: [] }),
  addComment: vi.fn(),
  updateComment: vi.fn(),
  deleteComment: vi.fn(),
  iterations: async () => ({ value: [] }) as unknown as Awaited<ReturnType<ItemClient['iterations']>>,
  workItemTypeStates: async () => ({ value: [] }),
  updateWorkItem: vi.fn(),
  attachment,
  uploadAttachment,
  connectionData: async () => ({ authenticatedUser: { id: 'a', providerDisplayName: 'Jansen, Anna' } }),
  picture: async () => undefined,
}
const onClose = vi.fn()
let root: Root

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)))
const button = (name: string) => [...document.querySelectorAll('button')].find((element) => element.textContent === name || element.getAttribute('aria-label') === name)
async function click(element: HTMLElement | undefined) {
  await act(async () => element!.click())
  await settle()
}
const list = () => [...document.querySelectorAll('section[aria-label=Attachments] li [title]:not(button)')].map((element) => element.getAttribute('title'))
const rowOf = (name: string) => document.querySelector(`li [title="${name}"]`)?.closest('button') ?? undefined
async function open() {
  const item: BacklogItem = { id: 1, title: 'Title', type: 'Bug', state: 'New', fields: {} }
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ItemDialog item={item} client={client} effortField="Effort" tree={[]} onClose={onClose} />
      </QueryClientProvider>,
    ),
  )
  await settle()
}
async function pick(size: number) {
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!
  const file = new File(['content'], 'new.mp4')
  Object.defineProperty(file, 'size', { value: size })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
  await settle()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
  vi.clearAllMocks()
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('lists the files, newest first, and loads only the images', async () => {
  relations = [attached('terms.pdf', 1), attached('design.png', 3), attached('<img src=x>.txt', 2)]
  await open()

  expect(list()).toEqual(['design.png', '<img src=x>.txt', 'terms.pdf'])
  expect(attachment.mock.calls).toEqual([[relations[1].url]])
  expect(document.querySelector('img[src=x]')).toBeNull()
})

it('offers only to attach files when there are none', async () => {
  relations = undefined
  await open()

  expect(button('Attach files')).toBeDefined()
  expect(document.querySelector('section[aria-label=Attachments] h3')).toBeNull()
})

it('downloads a file that is not an image, never as its own type', async () => {
  relations = [attached('page.html', 1)]
  await open()
  let saved: { href: string; download: string } | undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved = { href: this.href, download: this.download }
  })
  await click(rowOf('page.html'))

  expect(saved).toEqual({ href: 'blob:x', download: 'page.html' })
  expect(vi.mocked(URL.createObjectURL).mock.calls.map(([blob]) => (blob as Blob).type)).toEqual(['application/octet-stream'])
})

it('opens an image, steps to the next one, and Escape closes only the image', async () => {
  relations = [attached('one.png', 2), attached('two.png', 1)]
  await open()
  await click(rowOf('one.png'))
  expect(document.body.textContent).toContain('1 of 2')
  await click(button('Next image'))
  expect(document.body.textContent).toContain('2 of 2')

  await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
  await settle()
  expect(document.body.textContent).not.toContain('2 of 2')
  expect(onClose).not.toHaveBeenCalled()
})

it('says why a file is too large', async () => {
  relations = undefined
  await open()
  await pick(184 * 1024 * 1024)

  expect(document.querySelector('[role=alert]')?.textContent).toBe('184 MB is over the 60 MB limit')
  await click(button('Close'))
  expect(onClose).toHaveBeenCalledOnce()
})

it('asks before closing during an upload', async () => {
  relations = undefined
  await open()
  await pick(1024)
  expect(document.querySelector('[role=progressbar]')).not.toBeNull()
  await click(button('Close'))

  expect(onClose).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('A file is still uploading.')
  await click(button('Discard'))
  expect(onClose).toHaveBeenCalledOnce()
})
