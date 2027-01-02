// Animates an element from a height it had before a change to the height it has now,
// as when the description field opens and closes. Clipped only at the bottom: the
// field and its focus ring reach past the top and sides of the element, and an
// overflow clip would hide them. Returns a cleanup that stops the animation.
export function animateHeight(element: HTMLElement, from: number, duration = 200): (() => void) | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const to = element.offsetHeight
  if (to === from) return

  element.style.clipPath = 'inset(-0.5rem -1rem 0 -1rem)'
  const animation = element.animate({ height: [`${from}px`, `${to}px`] }, { duration, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
  const settle = () => {
    element.style.clipPath = ''
  }
  animation.onfinish = settle

  return () => {
    animation.cancel()
    settle()
  }
}
