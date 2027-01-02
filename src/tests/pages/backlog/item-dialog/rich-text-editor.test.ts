// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { editorExtensions, editorHtml, editorInput } from '../../../../pages/backlog/item-dialog/rich-text-editor.ts'

const editors: Editor[] = []

function open(html: string, loadAttachment = vi.fn(() => new Promise<Blob>(() => {}))) {
  const editor = new Editor({ extensions: editorExtensions({ loadImage: loadAttachment }), content: editorInput(html) })
  editors.push(editor)
  return editor
}

// What a save would write, after opening the description and changing nothing.
const roundTrip = (html: string) => editorHtml(open(html))

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy())
})

describe('the rich text editor', () => {
  it('turns Azure DevOps lines into paragraphs and keeps line breaks', () => {
    expect(roundTrip('<div>One</div><div>Two<br>three</div>')).toBe('<p>One</p><p>Two<br>three</p>')
  })

  it('shows a blank line from Azure DevOps as one line, and keeps it', () => {
    const editor = open('<div>One</div><div><span><br></span></div><div>Two<br></div><div><br>Three<br><br></div>')

    expect(editor.getHTML()).toBe('<p>One</p><p></p><p>Two</p><p><br>Three<br></p>')
    expect(editorHtml(editor)).toBe('<p>One</p><p><br></p><p>Two</p><p><br>Three<br></p>')
  })

  it.each(['<ul><li><p>a</p></li></ul>', '<h2>a</h2>', '<table><tbody><tr><td><p>a</p></td></tr></tbody></table>'])('adds no line on opening %s', (html) => {
    const editor = open(html)
    const before = editor.state.doc
    editor.commands.setTextSelection(3)

    expect(editor.state.doc.eq(before)).toBe(true)
  })

  it('adds a line to type on after a table, with the first edit', () => {
    const editor = open('<table><tbody><tr><td><p>a</p></td></tr></tbody></table>')
    editor.commands.insertContentAt(4, 'b')

    expect(editor.state.doc.lastChild?.type.name).toBe('paragraph')
  })

  it('keeps formatting, lists and headings', () => {
    const html = '<h2>Goal</h2><p><strong>Bold</strong> <em>italic</em> <u>under</u> <s>gone</s> <code>x</code></p><ul><li><p>a</p></li></ul><ol><li><p>b</p></li></ol>'

    expect(roundTrip(html)).toBe(html)
  })

  it('writes an image back with its own Azure DevOps address', () => {
    const url = 'https://dev.azure.com/org/project/_apis/wit/attachments/1?fileName=a.png'
    const html = roundTrip(`<p>Plan</p><img src="${url}" alt="Plan">`)

    expect(html).toContain(`src="${url.replaceAll('&', '&amp;')}"`)
    expect(html).not.toMatch(/data-src|blob:/)
  })

  it('shows images through the attachment loader, never by their address', () => {
    const url = 'https://dev.azure.com/org/project/_apis/wit/attachments/1'
    const loadAttachment = vi.fn(() => new Promise<Blob>(() => {}))
    const editor = open(`<img src="${url}" alt="Plan">`, loadAttachment)

    expect(loadAttachment).toHaveBeenCalledWith(url)
    expect(editor.view.dom.querySelector('img')?.hasAttribute('src')).toBe(false)
  })

  it('keeps embedded images', () => {
    const embedded = 'data:image/png;base64,iVBORw0KGgo='

    expect(roundTrip(`<img src="${embedded}">`)).toContain(`src="${embedded}"`)
  })

  it('keeps @mentions as mentions', () => {
    expect(roundTrip('<div><a href="#" data-vss-mention="version:2.0,abc">@Anna Jansen</a> please check</div>')).toBe(
      '<p><a href="#" data-vss-mention="version:2.0,abc">@Anna Jansen</a> please check</p>',
    )
  })

  it('keeps links', () => {
    expect(roundTrip('<p><a href="https://example.test">site</a></p>')).toContain('href="https://example.test"')
  })

  it('keeps tables and merged cells, without widths or styles', () => {
    const html = roundTrip('<table><tbody><tr><td colspan="2">a</td></tr><tr><td>b</td><td>c</td></tr></tbody></table>')

    expect(html).toMatch(/^<table><tbody><tr><td colspan="2"><p>a<\/p><\/td><\/tr>/)
    expect(html).not.toMatch(/style|colgroup|<p><\/p>$/)
  })

  it('never writes scripts or event handlers', () => {
    const html = roundTrip('<p onclick="alert(1)">text</p><script>alert(2)</script><img src="x" onerror="alert(3)">')

    expect(html).toBe('<p>text</p>')
  })

  it('clears the field when the description is emptied', () => {
    expect(roundTrip('')).toBeUndefined()
    expect(roundTrip('<p></p>')).toBeUndefined()
  })

  it('gives the same result when saved again, so an unchanged save is spotted', () => {
    const first = roundTrip('<div>One <b>two</b></div><table><tr><td>a</td></tr></table><img src="https://dev.azure.com/o/p/_apis/wit/attachments/2">')

    expect(roundTrip(first ?? '')).toBe(first)
  })
})
