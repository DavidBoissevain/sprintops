import { Image, type ImageOptions } from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Placeholder, TrailingNode } from '@tiptap/extensions'
import { DOMSerializer } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Extension, getMarkRange, Mark, mergeAttributes, type AnyExtension, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { caretAfter, selectedImage } from './image-edits.ts'
import type { ImageUploads } from './image-uploads.ts'
import { imageView } from './image-view.ts'
import { sanitizeRichText } from './rich-text.ts'

interface ImageLoading {
  loadImage: (src: string) => Promise<Blob>
  // The images added in this editor.
  uploads?: ImageUploads
}

// The HTML the editor starts from, and what a paste goes through: the same
// sanitizer as the reading view (D12), but mentions kept, so a save keeps them.
export const editorInput = (html: string) => sanitizeRichText(html, { keepMentions: true })

// A paste can also hold an image copied or cut in this editor.
export const pastedInput = (html: string, uploads?: ImageUploads) =>
  sanitizeRichText(html, { keepMentions: true, keepImage: (src) => uploads?.get(src) !== undefined })

// Remote images stay held back, as in `RichText`: the document only ever has
// `data-src`, so no serialization in the page can make the browser fetch one
// (D40). The node view loads it with the PAT, and `editorHtml` writes `src`.
const AttachmentImage = Image.extend<ImageOptions & ImageLoading>({
  addOptions() {
    return {
      ...(this.parent?.() as ImageOptions),
      loadImage: () => Promise.reject(new Error('No image loader')),
      uploads: undefined,
    }
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-src') ?? element.getAttribute('src'),
        renderHTML: ({ src }) => (src ? { 'data-src': src } : {}),
      },
      width: {
        default: null,
        // A number, as the editor sets it, so the same width isn't a change. A percentage stays as it is.
        parseHTML: (element) => {
          const width = element.getAttribute('width')
          return width && /^\d+$/.test(width) ? Number(width) : width
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'img[data-src]' }, { tag: 'img[src]' }]
  },

  addNodeView() {
    return imageView(this.options)
  },

  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        props: {
          // Typing with an image selected goes on after it, and doesn't replace it.
          handleTextInput: (view, _from, _to, text) => {
            if (!selectedImage(view.state)) return false
            view.dispatch(caretAfter(view.state.tr, view.state.selection.to).insertText(text).scrollIntoView())
            return true
          },
        },
      }),
    ]
  },
})

// An Azure DevOps @mention: `<a href="#" data-vss-mention="version:2.0,<id>">@Name</a>`.
// Parsed before Link, so it doesn't become a plain link to "#".
const VssMention = Mark.create({
  name: 'vssMention',
  priority: 1100,
  inclusive: false,
  excludes: '_',

  addAttributes() {
    return {
      mention: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-vss-mention'),
        renderHTML: ({ mention }) => ({ href: '#', 'data-vss-mention': mention }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'a[data-vss-mention]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['a', HTMLAttributes, 0]
  },

  // Backspace takes the whole mention: half a name would still notify the person.
  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection
        const mark = $from.nodeBefore?.marks.find(({ type }) => type === this.type)
        const range = empty && mark && getMarkRange($from, this.type, mark.attrs)
        return range ? this.editor.commands.deleteRange(range) : false
      },
    }
  },
})

const inlineTags = 'span, b, strong, i, em, u, s, strike, a, code'

// Whether a <br> ends its line without adding one, as in Azure DevOps' blank line, `<div><br></div>`.
function endsLine(lineBreak: Node) {
  for (let node: Node | null = lineBreak; node; node = node.parentNode) {
    let next = node.nextSibling
    while (next && next.nodeType !== Node.ELEMENT_NODE && !next.textContent?.trim()) next = next.nextSibling
    if (next) return next instanceof Element && !next.matches(`${inlineTags}, br, img`)
    if (!(node.parentNode instanceof Element && node.parentNode.matches(inlineTags))) return true
  }
  return true
}

// Leaves out the breaks that only end a line: the browser doesn't show those, but the
// editor would, as an extra line. `editorHtml` writes one back in each blank line.
const LineStarterKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) =>
      extension.name === 'hardBreak'
        ? (extension as typeof VssMention).extend({
            parseHTML: () => [{ tag: 'br', ignore: true, getAttrs: (element) => (endsLine(element) ? null : false) }, { tag: 'br' }],
          })
        : extension,
    )
  },
})

// An empty line after a table or image at the end, to type on. Added with the first edit
// and not on opening, where it would make the field grow and count as a change.
const TrailingLine = TrailingNode.extend({
  addProseMirrorPlugins() {
    return (this.parent?.() ?? []).map((plugin) => {
      const append = plugin.spec.appendTransaction
      plugin.spec.appendTransaction = function (transactions, before, after) {
        return transactions.some(({ docChanged }) => docChanged) ? append?.call(this, transactions, before, after) : null
      }
      return plugin
    })
  },
}).configure({ notAfter: ['bulletList', 'orderedList', 'heading'] })

// Without the column widths and `style` that Tiptap adds: the CSP blocks
// inline styles, and Azure DevOps would only get stray widths.
const PlainTable = Table.extend({
  renderHTML({ HTMLAttributes }) {
    const { style: _style, ...attributes } = HTMLAttributes
    return ['table', mergeAttributes(this.options.HTMLAttributes, attributes), ['tbody', 0]]
  },
}).configure({ resizable: false, View: null })

// Ctrl/Cmd+Enter saves, handled by the dialog's key handler. This only stops
// StarterKit from inserting a line break for it first.
const SaveShortcut = Extension.create({
  name: 'saveShortcut',
  priority: 1100,
  addKeyboardShortcuts: () => ({ 'Mod-Enter': () => true }),
})

export function editorExtensions({ loadImage, uploads, placeholder = '' }: ImageLoading & { placeholder?: string }): AnyExtension[] {
  return [
    LineStarterKit.configure({
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      trailingNode: false,
      dropcursor: { color: false, width: 2, class: 'drop-line' },
    }),
    TrailingLine,
    AttachmentImage.configure({ loadImage, uploads }),
    VssMention,
    PlainTable,
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({ placeholder }),
    SaveShortcut,
  ]
}

// Whether there is anything to post: text other than spaces, an image or a line.
export function hasContent({ state }: Pick<Editor, 'state'>) {
  let found = false
  state.doc.descendants((node) => {
    if (node.isText ? node.text?.trim() : node.isLeaf && node.type.name !== 'hardBreak') found = true
  })
  return found
}

// The text as Azure DevOps should store it, or undefined when it's empty, which
// clears a description. Built in an inert document, where no image loads, and
// without the empty paragraph Tiptap keeps after a table or image at the end. An image
// that `uploads` has no address for is left out, as nobody else could load it.
export function editorHtml(editor: Pick<Editor, 'state' | 'schema' | 'isEmpty'>, uploads?: ImageUploads): string | undefined {
  if (editor.isEmpty) return undefined

  const inert = document.implementation.createHTMLDocument('')
  const container = inert.createElement('div')
  container.append(DOMSerializer.fromSchema(editor.schema).serializeFragment(editor.state.doc.content, { document: inert }))

  for (const image of container.querySelectorAll('img[data-src]')) {
    const src = image.getAttribute('data-src') ?? ''
    const url = uploads ? uploads.urlOf(src) : src
    if (url) image.setAttribute('src', url)
    else image.remove()
    image.removeAttribute('data-src')
  }
  while (container.lastElementChild?.matches('p:empty')) container.lastElementChild.remove()
  // An empty <p> has no height outside the editor, so a blank line needs its break.
  for (const line of container.querySelectorAll('p:empty')) line.append(inert.createElement('br'))

  return container.innerHTML || undefined
}
