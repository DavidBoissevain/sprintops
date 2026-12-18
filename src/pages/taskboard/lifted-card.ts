import type { Input } from '@atlaskit/pragmatic-drag-and-drop/types'

// A solid copy of a card that follows the pointer while the card is dragged, held where
// it was grabbed. The browser's own drag image is faint and can't be styled.
export function liftCard(card: HTMLElement, start: Input) {
  const rect = card.getBoundingClientRect()
  const grab = { x: start.clientX - rect.left, y: start.clientY - rect.top }
  const style = getComputedStyle(card)
  const copy = card.cloneNode(true) as HTMLElement
  copy.setAttribute('aria-hidden', 'true')
  copy.removeAttribute('draggable')
  copy.classList.add('shadow-lg')
  Object.assign(copy.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    zIndex: '50',
    width: `${rect.width}px`,
    margin: '0',
    pointerEvents: 'none',
    // In the body it would take the body's text, not the board's.
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    color: style.color,
  })

  const moveTo = ({ clientX, clientY }: Input) => {
    copy.style.transform = `translate(${clientX - grab.x}px, ${clientY - grab.y}px)`
  }
  moveTo(start)
  document.body.append(copy)
  return { moveTo, remove: () => copy.remove() }
}
