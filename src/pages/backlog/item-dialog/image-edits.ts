import { closeHistory } from '@tiptap/pm/history'
import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import { NodeSelection, Selection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'

export interface TextImage {
  pos: number
  src: string
  alt: string
  // Undefined at its own size.
  width: number | undefined
}

export interface NewImage {
  src: string
  alt: string
  width?: number
}

const isImage = (node: Node | null | undefined) => node?.type.name === 'image'
const toImage = ({ attrs }: Node, pos: number): TextImage => ({
  pos,
  src: (attrs.src as string | null) ?? '',
  alt: (attrs.alt as string | null) ?? '',
  width: typeof attrs.width === 'number' ? attrs.width : undefined,
})

export function selectedImage({ selection }: Pick<EditorState, 'selection'>): TextImage | undefined {
  return selection instanceof NodeSelection && isImage(selection.node) ? toImage(selection.node, selection.from) : undefined
}

export function imagesIn(doc: Node) {
  const images: TextImage[] = []
  doc.descendants((node, pos) => {
    if (isImage(node)) images.push(toImage(node, pos))
  })
  return images
}

// Ctrl+Z undoes it by itself, and not together with what was typed just before.
const ownStep = (tr: Transaction) => closeHistory(tr)

// Puts the caret on the line after `pos`, and makes one when there is none. An image isn't
// left selected, because typing would then go over it.
export function caretAfter(tr: Transaction, pos: number) {
  const next = tr.doc.resolve(pos).nodeAfter && Selection.findFrom(tr.doc.resolve(pos), 1, true)
  if (next) return tr.setSelection(next)
  tr.insert(pos, tr.doc.type.schema.nodes.paragraph.create())
  return tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)))
}

// What is dragged, for the line that shows where it would land.
export const imageSlice = ({ schema }: Pick<EditorState, 'schema'>) => new Slice(Fragment.from(schema.nodes.image.create()), 0, 0)

// The place between two blocks nearest to `pos`.
export const dropPlace = (state: EditorState, pos: number) => dropPoint(state.doc, pos, imageSlice(state)) ?? pos

// Adds images at `at`, a place between two blocks, or at the caret. There an empty line makes
// way, and a line with text is split.
export function insertImages(state: EditorState, images: NewImage[], at?: number): Transaction {
  const { image } = state.schema.nodes
  const { tr } = state
  const fits = (pos: number) => {
    const place = tr.doc.resolve(pos)
    return !place.parent.isTextblock && place.parent.canReplaceWith(place.index(), place.index(), image)
  }

  let pos = Math.min(at ?? state.selection.to, tr.doc.content.size)
  const only = tr.doc.childCount === 1 ? tr.doc.firstChild : null
  const line = tr.doc.resolve(pos)
  if (only?.isTextblock && only.content.size === 0) {
    tr.delete(0, tr.doc.content.size)
    // The text can't be empty, so a line is left: the images come before it.
    pos = 0
  } else if (line.parent.isTextblock) {
    const [before, after] = [line.before(), line.after()]
    const inText = line.parentOffset > 0 && line.parentOffset < line.parent.content.size
    if (line.parent.content.size === 0 && line.node(-1).canReplaceWith(line.index(-1), line.indexAfter(-1), image)) {
      tr.delete(before, after)
      pos = before
    } else if (inText) {
      tr.split(pos)
      pos++
    } else pos = line.parentOffset === 0 && line.parent.content.size > 0 && fits(before) ? before : after
  }

  const nodes = images.map(({ src, alt, width }) => image.create({ src, alt, width: width ?? null }))
  tr.insert(pos, nodes)
  return ownStep(caretAfter(tr, pos + nodes.length).scrollIntoView())
}

// Changes one step at a time, which keeps the image selected.
export function changeImage({ tr, doc }: EditorState, pos: number, changes: { src?: string; alt?: string; width?: number | null }) {
  if (!isImage(doc.nodeAt(pos))) return tr
  for (const [name, value] of Object.entries(changes)) tr.setNodeAttribute(pos, name, value)
  // The height follows, so the image keeps its proportions.
  if ('width' in changes) tr.setNodeAttribute(pos, 'height', null)
  return ownStep(tr)
}

export function removeImage({ tr, doc }: EditorState, pos: number) {
  const node = doc.nodeAt(pos)
  return node && isImage(node) ? ownStep(tr.delete(pos, pos + node.nodeSize)) : tr
}
