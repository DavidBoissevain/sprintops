// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Editor } from '@tiptap/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { UploadedAttachment } from '../../../../lib/azure-devops.ts'
import { toasts } from '../../../../lib/toasts.ts'
import { selectedImage } from '../../../../pages/backlog/item-dialog/image-edits.ts'
import RichTextEditor from '../../../../pages/backlog/item-dialog/RichTextEditor.tsx'

const address = 'https://dev.azure.com/contoso/p/_apis/wit/attachments/1?fileName=plan.png'
const onSave = vi.fn()
const onCancel = vi.fn()
const upload = vi.fn<(file: File) => Promise<UploadedAttachment>>()
let root: Root
let finish: (uploaded: UploadedAttachment) => void
let fail: (error: Error) => void

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
const text = () => document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!
const button = (name: string) => [...document.querySelectorAll<HTMLElement>('button, [role^=menuitem]')].find((element) => element.textContent === name || element.getAttribute('aria-label') === name)
const click = async (name: string) => {
  await act(async () => button(name)!.click())
  await settle()
}
const press = (key: string, init: KeyboardEventInit = {}, element: Element = text()) =>
  act(async () => void element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })))
const selectImage = () => act(async () => void text().editor.commands.setNodeSelection(0))
const width = () => text().querySelector('img')?.getAttribute('width')
async function paste(files: File[], plain = '') {
  const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files, items: [], types: [], getData: (type: string) => (type === 'text/plain' ? plain : '') } })
  await act(async () => void text().dispatchEvent(event))
  await settle()
}
const png = new File(['bytes'], 'plan.png', { type: 'image/png' })

async function open(html: string | undefined) {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <RichTextEditor
          html={html}
          label="Description"
          placeholder=""
          submitLabel="Save"
          savingLabel="Saving…"
          frameClassName=""
          people={[]}
          loadAttachment={async () => new Blob(['x'])}
          uploadAttachment={upload}
          onFiles={vi.fn()}
          saving={false}
          onSave={onSave}
          onCancel={onCancel}
          onDirtyChange={vi.fn()}
        />
      </QueryClientProvider>,
    ),
  )
  await settle()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1600, close: () => undefined }))
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  Element.prototype.scrollIntoView = () => undefined
  document.elementFromPoint = () => null
  upload.mockImplementation(() => new Promise((resolve, reject) => ((finish = resolve), (fail = reject))))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('adds a pasted screenshot at medium size, and saves once it has been uploaded', async () => {
  await open(undefined)
  await paste([png])
  expect(width()).toBe('400')
  expect(text().querySelector('.image-status')?.textContent).toBe('Uploading…')
  expect(button('Save')).toHaveProperty('disabled', true)
  await press('Enter', { ctrlKey: true })
  expect(onSave).not.toHaveBeenCalled()

  await act(async () => finish({ id: '1', url: address }))
  await settle()
  await click('Save')
  expect(onSave).toHaveBeenCalledExactlyOnceWith(`<img alt="plan.png" width="400" src="${address}">`)
})

it('pastes the text and not the picture of it, as from Excel', async () => {
  await open(undefined)
  await paste([png], 'cell')

  expect(upload).not.toHaveBeenCalled()
})

it('offers to try a failed upload again, and lets go of Save when the image is removed', async () => {
  await open('<p>Text</p>')
  await paste([png])
  await act(async () => fail(new TypeError('x')))
  await settle()
  expect(document.body.textContent).toContain("An image didn't upload")
  await click('Try again')
  expect(upload).toHaveBeenCalledTimes(2)
  await act(async () => fail(new TypeError('x')))
  await settle()

  await act(async () => [...text().querySelectorAll('button')].find((element) => element.textContent === 'Remove')!.click())
  expect(text().querySelector('img')).toBeNull()
  expect(button('Save')).toHaveProperty('disabled', false)
})

it('says why a file is not added', async () => {
  const add = vi.spyOn(toasts, 'add').mockReturnValue('')
  vi.stubGlobal('createImageBitmap', async () => Promise.reject(new Error('x')))
  await open(undefined)
  await paste([png])

  expect(upload).not.toHaveBeenCalled()
  expect(add).toHaveBeenCalledWith({ title: 'Could not add "plan.png"', description: "This image can't be shown" })
})

it('shows the image tools while one is selected, and changes its size', async () => {
  await open(`<img src="${address}"><p>Text</p>`)
  await act(async () => void text().editor.commands.setTextSelection(3))
  expect(button('Bold')).toBeDefined()
  expect(button('Small')).toBeUndefined()

  await selectImage()
  expect(button('Bold')).toBeUndefined()
  expect(button('Original')?.getAttribute('aria-pressed')).toBe('true')
  const shown = text().querySelector('img')
  await click('Small')
  expect(width()).toBe('200')
  // The same element, so it isn't loaded again.
  expect(text().querySelector('img')).toBe(shown)
  await click('Original')
  expect(width()).toBeNull()
})

it('describes an image', async () => {
  await open(`<img src="${address}" alt="plan.png"><p>Text</p>`)
  await selectImage()
  await click('Describe')
  const input = document.querySelector<HTMLInputElement>('[aria-label="Description for screen readers"]')!
  expect(input.value).toBe('plan.png')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'The plan')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await press('Enter', {}, input)
  await settle()

  expect(text().querySelector('img')?.alt).toBe('The plan')
  expect(document.querySelector('[aria-label="Description for screen readers"]')).toBeNull()
})

it('removes with Delete, and Ctrl+Z brings it back', async () => {
  await open(`<img src="${address}"><p>Text</p>`)
  await selectImage()
  await press('Delete')
  expect(text().querySelector('img')).toBeNull()

  await act(async () => void text().editor.commands.undo())
  expect(text().querySelector('img')).not.toBeNull()
})

it('lets go of the image on the first Escape, and cancels on the second', async () => {
  await open(`<img src="${address}"><p>Text</p>`)
  await selectImage()
  await press('Escape')
  expect(onCancel).not.toHaveBeenCalled()
  expect(selectedImage(text().editor.state)).toBeUndefined()

  await press('Escape')
  expect(onCancel).toHaveBeenCalledOnce()
})

it('closes only the large view with Escape', async () => {
  await open(`<img src="${address}"><p>Text</p>`)
  await selectImage()
  await click('Show large')
  expect(document.body.textContent).toContain('1 of 1')
  await press('Escape', {}, document.activeElement!)
  await settle()

  expect(document.body.textContent).not.toContain('1 of 1')
  expect(onCancel).not.toHaveBeenCalled()
})

it('has its own menu on an image, and leaves the one on the text to the browser', async () => {
  await open(`<img src="${address}"><p>Text</p>`)
  const rightClick = async (element: Element) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
    await act(async () => void element.dispatchEvent(event))
    await settle()
    return event.defaultPrevented
  }
  expect(await rightClick(text().querySelector('p')!)).toBe(false)
  expect(document.querySelector('[role=menu]')).toBeNull()

  expect(await rightClick(text().querySelector('img')!)).toBe(true)
  expect([...document.querySelectorAll('[role^=menuitem]')].map((element) => element.textContent)).toEqual(['Show large', 'Describe…', 'Replace…', 'Small', 'Medium', 'Original', 'RemoveDel'])
  await click('Small')
  expect(width()).toBe('200')
  expect(onCancel).not.toHaveBeenCalled()
})
