import type { NodeViewRenderer } from '@tiptap/react'
import { changeImage, removeImage } from './image-edits.ts'
import type { ImageUploads } from './image-uploads.ts'
import { showAttachmentImage } from './rich-text.ts'

const minWidth = 48

function button(label: string, onClick: () => void) {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  element.addEventListener('click', onClick)
  return element
}

// An image in the editor: how its upload goes, and while it's selected two corners to drag
// for its size. Its address only ever goes to `loadImage`, never into the page (D40).
export function imageView({ loadImage, uploads }: { loadImage: (src: string) => Promise<Blob>; uploads?: ImageUploads }): NodeViewRenderer {
  return ({ node: initial, editor, getPos }) => {
    let node = initial
    const src = node.attrs.src as string | null
    const dom = document.createElement('div')
    dom.className = 'image-node'
    const image = document.createElement('img')
    // Dragged as a whole, and not as a file.
    image.draggable = false
    const status = document.createElement('div')
    status.className = 'image-status'
    status.setAttribute('role', 'status')
    dom.append(image, status)

    function showAttributes() {
      for (const name of ['alt', 'title', 'width', 'height']) {
        const value = node.attrs[name] as string | number | null
        if (value == null) image.removeAttribute(name)
        else image.setAttribute(name, String(value))
      }
    }

    function showStatus() {
      const upload = src ? uploads?.get(src) : undefined
      dom.toggleAttribute('data-pending', upload !== undefined && upload.status !== 'done')
      status.title = upload?.error ?? ''
      if (src && upload?.status === 'failed') {
        status.replaceChildren(
          "Couldn't upload",
          button('Try again', () => uploads?.retry(src)),
          button('Remove', () => {
            const pos = getPos()
            if (pos !== undefined) editor.view.dispatch(removeImage(editor.state, pos))
            editor.view.focus()
          }),
        )
      } else status.replaceChildren(upload?.status === 'uploading' ? 'Uploading…' : '')
    }

    let drag: { startX: number; startWidth: number; width?: number } | undefined
    function grip(side: 'left' | 'right') {
      const element = document.createElement('span')
      element.className = 'image-grip'
      element.dataset.side = side
      const stop = (commit: boolean) => {
        const width = drag?.width
        drag = undefined
        showStatus()
        const pos = getPos()
        if (commit && width !== undefined && pos !== undefined) editor.view.dispatch(changeImage(editor.state, pos, { width }))
        else showAttributes()
      }
      element.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        element.setPointerCapture(event.pointerId)
        drag = { startX: event.clientX, startWidth: image.offsetWidth }
      })
      element.addEventListener('pointermove', (event) => {
        if (!drag) return
        const by = (event.clientX - drag.startX) * (side === 'left' ? -1 : 1)
        if (by === 0 && drag.width === undefined) return
        const room = dom.parentElement?.clientWidth || Infinity
        drag.width = Math.round(Math.max(minWidth, Math.min(room, drag.startWidth + by)))
        image.setAttribute('width', String(drag.width))
        image.removeAttribute('height')
        status.textContent = `${drag.width} px`
      })
      element.addEventListener('pointerup', () => drag && stop(true))
      element.addEventListener('pointercancel', () => drag && stop(false))
      // Otherwise the browser starts dragging the image itself.
      element.addEventListener('mousedown', (event) => event.preventDefault())
      return element
    }
    dom.append(grip('left'), grip('right'))

    showAttributes()
    showStatus()
    const unsubscribe = uploads?.subscribe(showStatus)
    const cleanup = src ? showAttachmentImage(image, src, loadImage) : undefined

    return {
      dom,
      // Another image draws anew. A new size or description doesn't load it again.
      update: (next) => {
        if (next.type !== node.type || next.attrs.src !== src) return false
        node = next
        showAttributes()
        return true
      },
      // The corners and buttons are the image's own, and no edit of the text.
      stopEvent: (event) => (event.type === 'dragstart' && drag !== undefined) || (event.target instanceof Element && event.target.closest('.image-grip, button') !== null),
      ignoreMutation: () => true,
      destroy: () => {
        unsubscribe?.()
        cleanup?.()
      },
    }
  }
}
