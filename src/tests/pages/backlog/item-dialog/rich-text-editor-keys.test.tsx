// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Editor } from '@tiptap/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogTitle } from '../../../../components/ui/dialog.tsx'
import RichTextEditor from '../../../../pages/backlog/item-dialog/RichTextEditor.tsx'

let root: Root
const onSave = vi.fn()
const onCancel = vi.fn()
const onDialogChange = vi.fn()

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  // jsdom has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  Element.prototype.scrollIntoView = () => undefined
  document.elementFromPoint = () => null
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Dialog open onOpenChange={onDialogChange}>
          <DialogContent>
            <DialogTitle>Item</DialogTitle>
            <RichTextEditor
              html={undefined}
              label="Comment"
              placeholder="Add a comment…"
              submitLabel="Comment"
              savingLabel="Posting…"
              required
              frameClassName=""
              people={[{ id: 'a', displayName: 'Jansen, Anna' }]}
              loadAttachment={vi.fn()}
              uploadAttachment={vi.fn()}
              onFiles={vi.fn()}
              minHeight={80}
              saving={false}
              onSave={onSave}
              onCancel={onCancel}
              onDirtyChange={vi.fn()}
            />
          </DialogContent>
        </Dialog>
      </QueryClientProvider>,
    ),
  )
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const text = () => document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!
const submit = () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Comment')!
const people = () => document.querySelectorAll('[role=option]')
const type = (value: string) =>
  act(async () => {
    for (const char of value) text().editor.view.dispatch(text().editor.state.tr.insertText(char))
  })
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(async () => void text().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })))

it('closes the list on the first Escape and the editor on the second, never the dialog', async () => {
  await type('@')
  expect(people()).toHaveLength(1)
  expect(text().getAttribute('aria-activedescendant')).toBe(people()[0].id)

  await press('Escape')
  expect(people()).toHaveLength(0)
  expect(onCancel).not.toHaveBeenCalled()

  await press('Escape')
  expect(onCancel).toHaveBeenCalledOnce()
  expect(onDialogChange).not.toHaveBeenCalled()

  // Outside the editor, Escape does close the dialog.
  await act(async () => void document.querySelector('[data-slot=dialog-title]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(onDialogChange).toHaveBeenCalledOnce()
})

it('picks on a click and posts on Ctrl+Enter', async () => {
  await type('@an')
  await act(async () => (people()[0] as HTMLElement).click())
  await press('Enter', { ctrlKey: true })

  expect(onSave).toHaveBeenCalledWith('<p><a href="#" data-vss-mention="version:2.0,a">@Anna Jansen</a> </p>')
})

it('opens the list from the format bar', async () => {
  await type('Hi')
  await act(async () => document.querySelector<HTMLElement>('[aria-label="Mention someone"]')!.click())

  expect(people()).toHaveLength(1)
  expect(text().textContent).toBe('Hi @')
})

it('does not post an empty comment or only spaces', async () => {
  expect(submit().disabled).toBe(true)
  await type('  ')
  await press('Enter', { ctrlKey: true })
  expect(submit().disabled).toBe(true)
  expect(onSave).not.toHaveBeenCalled()

  await type('x')
  expect(submit().disabled).toBe(false)
})

it('gets taller with the grabber, and never smaller than it opened', async () => {
  const grabber = document.querySelector<HTMLElement>('[role=separator][aria-label="Resize comment"]')!
  const field = grabber.parentElement!
  // jsdom has no layout.
  Object.defineProperty(field, 'offsetHeight', { get: () => parseInt(field.style.minHeight) })
  const pressOn = (key: string) => act(async () => void grabber.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  expect(field.style.minHeight).toBe('80px')

  await pressOn('ArrowDown')
  expect(field.style.minHeight).toBe('104px')
  await pressOn('ArrowUp')
  await pressOn('ArrowUp')
  expect(field.style.minHeight).toBe('80px')
})
