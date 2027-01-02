import DOMPurify from 'dompurify'

const allowedTags = [
  'p', 'div', 'br', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'a', 'img', 'code', 'pre',
  'blockquote', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
]
// `colspan` and `rowspan` keep merged cells, also through an edit in Tiptap.
const allowedAttributes = ['href', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan', 'data-vss-mention']
const embeddedImage = /^data:image\/(png|jpeg|gif|webp)[;,]/i
const remoteUrl = /^https?:/i

// The browser must not load a remote image itself: most need the PAT, and an
// untrusted URL must not be fetched at all. RichText loads them from `data-src`.
function holdBackImage(image: Element) {
  const heldBack = image.getAttribute('data-src')
  if (heldBack !== null && !(remoteUrl.test(heldBack) || keepImage?.(heldBack))) image.removeAttribute('data-src')

  const src = image.getAttribute('src')
  if (!src || embeddedImage.test(src)) return

  image.removeAttribute('src')
  if (remoteUrl.test(src)) image.setAttribute('data-src', src)
}

// Azure DevOps writes @mentions as links to "#", which lead nowhere here. They only
// get a mark, for their colour, and the person's id stays out of the page.
// The editor keeps them as they are, so a saved mention still notifies in DevOps.
function prepareLink(link: Element, isMention: boolean) {
  if (isMention) {
    if (keepMentions) return
    link.removeAttribute('href')
    link.setAttribute('data-mention', '')
  } else if (link.hasAttribute('href')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }
}

// Set only for the length of one synchronous `sanitizeRichText` call, which the hook reads.
let keepMentions = false
let keepImage: ((src: string) => boolean) | undefined

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  const isMention = node.hasAttribute('data-vss-mention')
  if (!(isMention && keepMentions && node.nodeName === 'A')) node.removeAttribute('data-vss-mention')

  if (node.nodeName === 'IMG') holdBackImage(node)
  if (node.nodeName === 'A') prepareLink(node, isMention)
})

// Work item HTML is untrusted (decision D12). Inline styles go too, because the
// CSP blocks them anyway and the text then takes on the app's own look.
// `keepMentions` is for the editor, which writes them back. `keepImage` is for a paste, as
// an image copied in the editor only has `data-src`: it says which of its own uploads to keep.
export function sanitizeRichText(html: string, options: { keepMentions?: boolean; keepImage?: (src: string) => boolean } = {}) {
  keepMentions = options.keepMentions ?? false
  keepImage = options.keepImage
  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: allowedTags,
      ALLOWED_ATTR: keepImage ? [...allowedAttributes, 'data-src'] : allowedAttributes,
      // Their values, "version:2.0,<id>" and "upload:1", would otherwise be rejected as an unknown URL scheme.
      ADD_URI_SAFE_ATTR: ['data-vss-mention', 'data-src'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    })
  } finally {
    keepMentions = false
    keepImage = undefined
  }
}

// Shows an image held back by the sanitizer, loaded with the PAT as a blob.
// A failed image keeps no source, so the browser shows its alt text.
// Returns the cleanup, which also stops a load still on its way.
export function showAttachmentImage(image: HTMLImageElement, url: string, loadAttachment: (url: string) => Promise<Blob>) {
  let objectUrl: string | undefined
  let cancelled = false

  loadAttachment(url).then(
    (blob) => {
      if (cancelled) return
      objectUrl = URL.createObjectURL(blob)
      image.src = objectUrl
    },
    () => {
      // Nothing more to show.
    },
  )

  return () => {
    cancelled = true
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}
