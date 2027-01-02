// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { caretAfter, changeImage, imagesIn, insertImages, removeImage, selectedImage } from '../../../../pages/backlog/item-dialog/image-edits.ts'
import { createImageUploads } from '../../../../pages/backlog/item-dialog/image-uploads.ts'
import { editorExtensions, editorHtml, editorInput, pastedInput } from '../../../../pages/backlog/item-dialog/rich-text-editor.ts'

const address = 'https://dev.azure.com/contoso/p/_apis/wit/attachments/1?fileName=a.png'
const file = new File(['bytes'], 'a.png', { type: 'image/png' })
const settle = () => new Promise((resolve) => setTimeout(resolve))
const image = (src: string, more = '') => `<img alt="a.png"${more} src="${src}">`

let editor: Editor
function open(html: string, upload = async () => ({ id: '1', url: address })) {
  const uploads = createImageUploads(upload)
  editor = new Editor({ extensions: editorExtensions({ loadImage: vi.fn(() => new Promise<Blob>(() => undefined)), uploads }), content: editorInput(html) })
  return uploads
}
const at = (pos: number) => editor.commands.setTextSelection(pos)
const insert = (...sources: string[]) => editor.view.dispatch(insertImages(editor.state, sources.map((src) => ({ src, alt: 'a.png' }))))
const saved = () => editorHtml(editor)
const select = () => editor.commands.setNodeSelection(imagesIn(editor.state.doc)[0].pos)

afterEach(() => editor.destroy())

describe('adding an image', () => {
  it('takes the place of an empty text, with a line to type on', () => {
    open('')
    insert(address)
    editor.view.dispatch(editor.state.tr.insertText('after'))

    expect(saved()).toBe(`${image(address)}<p>after</p>`)
  })

  it('splits the line at the caret', () => {
    open('<p>onetwo</p>')
    at(4)
    insert(address)

    expect(saved()).toBe(`<p>one</p>${image(address)}<p>two</p>`)
  })

  it('goes before or after a line with the caret at its edge, and replaces an empty line', () => {
    open('<p>one</p><p>two</p>')
    at(1)
    insert(address)
    expect(saved()).toBe(`${image(address)}<p>one</p><p>two</p>`)

    editor.commands.setContent('<p>one</p><p></p><p>two</p>')
    at(6)
    insert(address)
    expect(saved()).toBe(`<p>one</p>${image(address)}<p>two</p>`)
  })

  it('keeps several in order, also in a list and a table cell', () => {
    open('<ul><li><p>one</p></li></ul>')
    at(6)
    insert(`${address}&n=1`, `${address}&n=2`)
    expect(imagesIn(editor.state.doc).map(({ src }) => src)).toEqual([`${address}&n=1`, `${address}&n=2`])
    expect(saved()).toMatch(/^<ul><li><p>one<\/p><img/)

    editor.commands.setContent('<table><tbody><tr><td><p></p></td></tr></tbody></table>')
    at(4)
    insert(address)
    expect(saved()).toContain(`<td>${image(address)}`)
  })

  it('works in an empty list item, which needs its line', () => {
    open('<ul><li><p></p></li></ul>')
    at(3)
    insert(address)

    expect(imagesIn(editor.state.doc)).toHaveLength(1)
    expect(() => editor.state.doc.check()).not.toThrow()
  })
})

describe('changing an image', () => {
  it('sets a width without a height, and stays selected', () => {
    open(image(address, ' width="800" height="600"'))
    select()
    editor.view.dispatch(changeImage(editor.state, 0, { width: 200 }))

    expect(saved()).toBe(image(address, ' width="200"'))
    expect(selectedImage(editor.state)).toMatchObject({ pos: 0, width: 200 })
  })

  it('sees the width it was saved with as no change', () => {
    open(`${image(address, ' width="200"')}<p>Text</p>`)
    const before = editor.state.doc
    editor.view.dispatch(changeImage(editor.state, 0, { width: 200 }))

    expect(editor.state.doc.eq(before)).toBe(true)
  })

  it('goes back step by step, also after an upload has finished', async () => {
    const uploads = open('<p>one</p>')
    at(4)
    const key = uploads.add(file)
    insert(key)
    const { pos } = imagesIn(editor.state.doc)[0]
    editor.view.dispatch(removeImage(editor.state, pos))
    await settle()
    expect(saved()).toBe('<p>one</p>')

    editor.commands.undo()
    expect(editorHtml(editor, uploads)).toBe(`<p>one</p>${image(address)}`)
  })

  it('types on after it, and does not replace it', () => {
    open(image(address))
    select()
    editor.view.someProp('handleTextInput', (handle) => handle(editor.view, 0, 1, 'x', () => editor.state.tr))

    expect(saved()).toBe(`${image(address)}<p>x</p>`)
  })

  it('leaves a later line alone when it lets go of the image', () => {
    open(`${image(address)}<p>two</p>`)
    editor.view.dispatch(caretAfter(editor.state.tr, 1))

    expect(editor.state.selection.from).toBe(2)
    expect(saved()).toBe(`${image(address)}<p>two</p>`)
  })
})

describe('saving', () => {
  it('writes the address of an upload and leaves out one that has none', async () => {
    const uploads = open('<p>one</p>')
    at(4)
    insert(uploads.add(file))
    expect(editorHtml(editor, uploads)).toBe('<p>one</p>')

    await settle()
    expect(editorHtml(editor, uploads)).toBe(`<p>one</p>${image(address)}`)
  })
})

describe('pasting', () => {
  it('keeps an image copied in the editor, and its own uploads', () => {
    const uploads = open('')
    const key = uploads.add(file)

    expect(pastedInput(`<img data-src="${address}">`, uploads)).toContain(`data-src="${address}"`)
    expect(pastedInput(`<img data-src="${key}">`, uploads)).toContain(`data-src="${key}"`)
  })

  it.each(['upload:999999', 'javascript:alert(1)', 'blob:https://evil.test/a', 'data:image/svg+xml,<svg/>', '/relative.png'])('drops %s', (src) => {
    const uploads = open('')

    expect(pastedInput(`<img data-src="${src}">`, uploads)).not.toContain('data-src')
  })

  it('never lets through what reading would not', () => {
    const uploads = open('')
    const html = pastedInput('<img data-src="https://evil.test/a.png" onerror="alert(1)" style="x" data-other="y"><script>alert(2)</script>', uploads)

    expect(html).not.toMatch(/ src=|onerror|style|data-other|script/)
    // Only for that one paste.
    expect(editorInput(`<img data-src="${address}">`)).not.toContain('data-src')
  })
})
