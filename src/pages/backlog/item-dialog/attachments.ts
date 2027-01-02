import type { PatchOperation, WorkItemRelation } from '../../../lib/azure-devops.ts'

const attachmentLink = 'AttachedFile'

export interface Attachment {
  url: string
  name: string
  size: number | undefined
  addedOn: string | undefined
}

// A loaded file's query key. Its content never changes.
export const attachmentFileKey = (url: string) => ['attachment', url]

const timeOf = ({ addedOn }: Attachment) => (addedOn ? Date.parse(addedOn) : 0)

// An item's files, newest first.
export const toAttachments = (relations: WorkItemRelation[] = []): Attachment[] =>
  relations
    .filter(({ rel }) => rel === attachmentLink)
    .map(({ url, attributes }) => ({ url, name: attributes?.name || 'Attachment', size: attributes?.resourceSize, addedOn: attributes?.authorizedDate }))
    .sort((a, b) => timeOf(b) - timeOf(a))

// An upload's URL has a query that the relation made from it doesn't.
const withoutQuery = (url: string) => url.split('?')[0]
const indexOf = (relations: WorkItemRelation[], url: string) =>
  relations.findIndex((relation) => relation.rel === attachmentLink && withoutQuery(relation.url) === withoutQuery(url))

export const isLinked = (relations: WorkItemRelation[] = [], url: string) => indexOf(relations, url) >= 0
export const withoutLink = (relations: WorkItemRelation[] = [], url: string) => relations.filter((_, index) => index !== indexOf(relations, url))

// No test on `rev`: another file or an edited field is no reason to refuse this one.
export const linkPatch = (url: string, name: string): PatchOperation[] => [
  { op: 'add', path: '/relations/-', value: { rel: attachmentLink, url, attributes: { name } } },
]

// Links are removed by their place in the list, so the test makes sure it's still this
// file's. Nothing when the item no longer has the file.
export function unlinkPatch(relations: WorkItemRelation[] = [], url: string): PatchOperation[] | undefined {
  const index = indexOf(relations, url)
  if (index < 0) return undefined
  return [
    { op: 'test', path: `/relations/${index}/url`, value: relations[index].url },
    { op: 'remove', path: `/relations/${index}` },
  ]
}

const kilobyte = 1024
const megabyte = kilobyte * 1024

// Azure DevOps' own limits.
const maxSize = 60 * megabyte
const maxCount = 100

// Why Azure DevOps would refuse a file on an item that has `count` already.
export function refusalOf(size: number, count: number) {
  if (size > maxSize) return `${formatSize(size)} is over the 60 MB limit`
  if (count >= maxCount) return `An item can have at most ${maxCount} attachments`
  return undefined
}

export function formatSize(bytes: number) {
  if (bytes === 0) return '0 KB'
  // From here it would round to 1024 KB.
  if (bytes < 1023.5 * kilobyte) return `${Math.max(1, Math.round(bytes / kilobyte))} KB`
  const size = bytes / megabyte
  // Rounded up just over the limit, so the message never says "60 MB is over the 60 MB limit".
  if (bytes > maxSize) return `${Math.ceil(size)} MB`
  return `${size.toFixed(size < 9.95 ? 1 : 0)} MB`
}

const extensionOf = (name: string) => /\.([^.\s]{1,8})$/.exec(name)?.[1].toLowerCase() ?? ''

// The start can be cut off with an ellipsis; the end keeps the extension in view.
export function splitName(name: string) {
  const extension = extensionOf(name)
  const end = Math.max(0, name.length - (extension ? extension.length + 4 : 3))
  return { start: name.slice(0, end), end: name.slice(end) }
}

export type FileKind = 'image' | 'text' | 'sheet' | 'archive' | 'video' | 'code' | 'other'

// SVG isn't an image here: it can hold scripts, and its blob wouldn't show.
const extensions: Record<Exclude<FileKind, 'other'>, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'],
  text: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'log', 'ppt', 'pptx', 'msg', 'eml'],
  sheet: ['xls', 'xlsx', 'xlsm', 'csv', 'ods'],
  archive: ['zip', '7z', 'rar', 'gz', 'tar'],
  video: ['mp4', 'mov', 'webm', 'avi', 'mkv'],
  code: ['json', 'xml', 'html', 'js', 'ts', 'css', 'sql', 'py', 'yml', 'yaml', 'svg'],
}

export function kindOf(name: string): FileKind {
  const extension = extensionOf(name)
  return (Object.keys(extensions) as (keyof typeof extensions)[]).find((kind) => extensions[kind].includes(extension)) ?? 'other'
}

// A larger image only loads once it's opened, so a list of photos doesn't fetch hundreds of megabytes.
const maxThumbnailSize = 10 * megabyte
export const hasThumbnail = ({ name, size }: Attachment) => kindOf(name) === 'image' && size !== undefined && size <= maxThumbnailSize
