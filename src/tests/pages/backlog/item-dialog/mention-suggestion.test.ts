// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMentionSuggestion, type MentionSuggestion } from '../../../../pages/backlog/item-dialog/mention-suggestion.ts'
import { editorExtensions, editorHtml, editorInput } from '../../../../pages/backlog/item-dialog/rich-text-editor.ts'

const people = [
  { id: 'a', displayName: 'Jansen, Anna' },
  { id: 'b', displayName: 'Bakker, Sam' },
  { id: 'c', displayName: 'Visser, Sam' },
]
const mention = (id: string, name: string) => `<a href="#" data-vss-mention="version:2.0,${id}">@${name}</a>`
let editor: Editor
let list: MentionSuggestion | undefined

function open(html = '') {
  list = undefined
  const mentions = createMentionSuggestion((next) => (list = next))
  mentions.setPeople(people)
  editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: [...editorExtensions({ loadAttachment: vi.fn() }), mentions.extension],
    content: editorInput(html),
  })
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  return mentions
}
const type = (text: string) => {
  for (const char of text) editor.view.dispatch(editor.state.tr.insertText(char))
}
const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  editor.view.dom.dispatchEvent(event)
  return event
}
const names = () => list?.people.map(({ id }) => id)

afterEach(() => {
  editor.destroy()
  document.body.replaceChildren()
})

describe('mentioning someone', () => {
  it('opens on "@" and narrows down while typing', () => {
    open()
    type('Hi @')
    expect(names()).toEqual(['a', 'b', 'c'])
    type('sam')
    expect(names()).toEqual(['b', 'c'])
    type(' v')
    expect(names()).toEqual(['c'])
  })

  it('writes a mention with the arrow keys and Enter', () => {
    open()
    type('Hi @sam')
    press('ArrowDown')
    press('Enter')

    expect(editorHtml(editor)).toBe(`<p>Hi ${mention('c', 'Sam Visser')} </p>`)
    expect(list).toBeUndefined()
  })

  it('goes on as normal text after a mention', () => {
    open()
    type('@anna')
    press('Tab')
    type('look')

    expect(editorHtml(editor)).toBe(`<p>${mention('a', 'Anna Jansen')} look</p>`)
  })

  it('stays closed in an address, in a sentence and at the end of a mention', () => {
    open()
    type('mail a@')
    expect(list).toBeUndefined()
    type(' see @ three')
    expect(list).toBeUndefined()

    editor.destroy()
    open(`<p>${mention('a', 'Anna Jansen')}</p>`)
    type('')
    editor.commands.setTextSelection(3)
    editor.commands.setTextSelection(13)
    expect(list).toBeUndefined()
  })

  it('says when nobody is found, and leaves Enter to the text', () => {
    open()
    type('@zz')
    expect(names()).toEqual([])
    press('Enter')
    expect(editor.state.doc.childCount).toBe(2)
  })

  it('closes on Escape, and tells that Escape from the next', () => {
    const mentions = open()
    type('@')
    expect(mentions.tookEscape(press('Escape'))).toBe(true)
    expect(list).toBeUndefined()
    expect(mentions.tookEscape(press('Escape'))).toBe(false)
  })

  it('leaves Ctrl+Enter to posting', () => {
    open()
    type('@')
    press('Enter', { ctrlKey: true })
    expect(editor.getText()).toBe('@')
  })
})

describe('Backspace', () => {
  it('removes a whole mention, and only that one', () => {
    open(`<p>${mention('a', 'Anna Jansen')}${mention('b', 'Sam Bakker')}</p>`)
    press('Backspace')
    expect(editorHtml(editor)).toBe(`<p>${mention('a', 'Anna Jansen')}</p>`)
  })

  it('works as always on other text', () => {
    open(`<p>${mention('a', 'Anna Jansen')} x</p>`)
    press('Backspace')
    expect(editorHtml(editor)).toContain(mention('a', 'Anna Jansen'))
  })
})
