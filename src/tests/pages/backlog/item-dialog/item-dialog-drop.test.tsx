// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BacklogItem } from '../../../../pages/backlog/backlog-tree.ts'
import type { ItemClient } from '../../../../pages/backlog/item-dialog/item-details.ts'
import { ItemDialog } from '../../../../pages/backlog/item-dialog/ItemDialog.tsx'

vi.mock('../../../../config.ts', () => ({ connection: { organization: 'contoso', project: 'Fabrikam', team: 'Web' } }))

// Stands in for the browser's drag and drop: a test drops on an element itself.
type Target = { element: Element; canDrop: (args: object) => boolean; onDrop: (args: object) => void; onDropTargetChange: (args: object) => void }
const targets = vi.hoisted(() => new Set<unknown>()) as Set<Target>
vi.mock('@atlaskit/pragmatic-drag-and-drop/external/adapter', () => ({
  dropTargetForExternal: (target: Target) => {
    targets.add(target)
    return () => targets.delete(target)
  },
  monitorForExternal: () => () => undefined,
}))
vi.mock('@atlaskit/pragmatic-drag-and-drop/external/file', () => ({
  containsFiles: () => true,
  getFiles: ({ source }: { source: { files: File[] } }) => source.files,
}))

const uploadAttachment = vi.fn<ItemClient['uploadAttachment']>(() => new Promise(() => undefined))
const client: ItemClient = {
  teamKey: ['Fabrikam', 'Web'],
  workItem: async () => ({ id: 1, rev: 1, fields: { 'System.Title': 'Title', 'System.WorkItemType': 'Bug', 'System.State': 'New', 'System.IterationPath': 'Fabrikam', 'System.Description': '<p>About</p>' } }),
  comments: async () => ({ comments: [] }),
  addComment: vi.fn(),
  updateComment: vi.fn(),
  deleteComment: vi.fn(),
  iterations: async () => ({ value: [] }) as unknown as Awaited<ReturnType<ItemClient['iterations']>>,
  workItemTypeStates: async () => ({ value: [] }),
  updateWorkItem: vi.fn(),
  attachment: vi.fn(),
  uploadAttachment,
  connectionData: async () => ({ authenticatedUser: { id: 'a', providerDisplayName: 'Jansen, Anna' } }),
  picture: async () => undefined,
}
let root: Root
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)))
const png = new File(['x'], 'plan.png', { type: 'image/png' })
const pdf = new File(['x'], 'terms.pdf', { type: 'application/pdf' })

// The targets around the element that take it, innermost first, as the library gives them.
function aim(element: Element, files: File[]) {
  const source = { files, items: files.map(({ type }) => ({ kind: 'file', type })) }
  const hit = [...targets].filter((target) => target.element.contains(element) && target.canDrop({ source })).sort((a, b) => (a.element.contains(b.element) ? 1 : -1))
  return { hit, args: (self: Target) => ({ source, self, location: { current: { dropTargets: hit, input: { clientX: 0, clientY: 0 } } } }) }
}
async function drop(element: Element, files: File[]) {
  const { hit, args } = aim(element, files)
  await act(async () => hit.forEach((target) => target.onDrop(args(target))))
  await settle()
}
const editorImages = () => [...document.querySelectorAll('.ProseMirror img')].map((image) => image.getAttribute('alt'))
const attached = () => [...document.querySelectorAll('section[aria-label=Attachments] li [title]:not(button)')].map((element) => element.getAttribute('title'))
const description = () => [...document.querySelectorAll('p')].find((element) => element.textContent === 'About')!
const commentField = () => [...document.querySelectorAll('button')].find((element) => element.textContent === 'Add a comment…')!

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('createImageBitmap', async () => ({ width: 100, close: () => undefined }))
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined })
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  Element.prototype.scrollIntoView = () => undefined
  document.elementFromPoint = () => null
  await import('../../../../pages/backlog/item-dialog/RichTextEditor.tsx')
  root = createRoot(document.body.appendChild(document.createElement('div')))
  const item: BacklogItem = { id: 1, title: 'Title', type: 'Bug', state: 'New', fields: {} }
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ItemDialog item={item} client={client} effortField="Effort" tree={[]} onClose={vi.fn()} />
      </QueryClientProvider>,
    ),
  )
  await settle()
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  targets.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('opens the description with an image dropped on it, and attaches nothing', async () => {
  await drop(description(), [png])

  expect(editorImages()).toEqual(['plan.png'])
  expect(attached()).toEqual([])
  expect(uploadAttachment).toHaveBeenCalledOnce()

  // And once it's open, the editor takes the next one.
  await drop(document.querySelector('.ProseMirror')!, [png])
  expect(editorImages()).toEqual(['plan.png', 'plan.png'])
})

it('opens the comment field with an image dropped on it', async () => {
  await drop(commentField(), [png])

  expect(document.querySelector('.ProseMirror')?.getAttribute('aria-label')).toBe('Comment')
  expect(editorImages()).toEqual(['plan.png'])
  expect(attached()).toEqual([])
})

it('attaches an image dropped beside the text, and any other file wherever it lands', async () => {
  await drop(document.querySelector('dl')!, [png])
  await drop(description(), [pdf])

  expect(attached()).toEqual(['terms.pdf', 'plan.png'])
  expect(document.querySelector('.ProseMirror')).toBeNull()
})

it('splits a mixed drop on a text', async () => {
  await drop(description(), [png, pdf])

  expect(editorImages()).toEqual(['plan.png'])
  expect(attached()).toEqual(['terms.pdf'])
})

it('covers the dialog only while the file is not over a text', async () => {
  const over = async (element: Element, files: File[]) => {
    const { args } = aim(element, files)
    await act(async () => targets.forEach((target) => target.onDropTargetChange(args(target))))
    return [...document.querySelectorAll('span')].find((each) => each.textContent?.startsWith('Drop to attach'))!.parentElement!.classList.contains('grid')
  }

  expect(await over(document.querySelector('dl')!, [png])).toBe(true)
  expect(await over(description(), [png])).toBe(false)
  expect(await over(description(), [pdf])).toBe(true)
})
