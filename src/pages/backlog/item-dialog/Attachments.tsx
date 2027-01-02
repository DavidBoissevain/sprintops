import { Download, File, FileArchive, FileCode, FilePlay, FileSpreadsheet, FileText, Image, LoaderCircle, Paperclip, Plus, RotateCw, Trash2, X, type LucideIcon } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatDate } from '../../../lib/presentation.ts'
import { AttachmentImage } from './AttachmentImage.tsx'
import { formatSize, hasThumbnail, kindOf, type Attachment, type FileKind } from './attachments.ts'
import { FileName } from './FileName.tsx'
import { ImageViewer } from './ImageViewer.tsx'
import type { Upload, useAttachments } from './use-attachments.ts'
import { useDownload } from './use-download.ts'

const icons: Record<FileKind, LucideIcon> = {
  image: Image,
  text: FileText,
  sheet: FileSpreadsheet,
  archive: FileArchive,
  video: FilePlay,
  code: FileCode,
  other: File,
}

function FileIcon({ name }: { name: string }) {
  const Icon = icons[kindOf(name)]
  return <Icon aria-hidden className="size-4" />
}

const Thumbnail = ({ children }: { children: ReactNode }) => (
  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded bg-foreground/7 text-muted-foreground">{children}</span>
)

function RowButton({ action, name, icon: Icon, spin, ...props }: { action: string; name: string; icon: LucideIcon; spin?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon-xs" aria-label={`${action} "${name}"`} title={action} className="text-muted-foreground hover:bg-foreground/10 dark:hover:bg-foreground/10" {...props}>
      <Icon className={cn('size-3.5', spin && 'animate-spin')} />
    </Button>
  )
}

const row = 'group/file relative -mx-1.5 flex items-center gap-1 rounded-md pr-1'

// Out of the way until the row is hovered or has the focus, so the name has the full width. A touch screen has no hover.
const onHover =
  'pointer-events-none absolute right-1 opacity-0 group-hover/file:pointer-events-auto group-hover/file:static group-hover/file:opacity-100 group-has-focus-visible/file:pointer-events-auto group-has-focus-visible/file:static group-has-focus-visible/file:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:opacity-100'

function AttachmentRow({
  attachment,
  editable,
  loadAttachment,
  onView,
  onRemove,
}: {
  attachment: Attachment
  editable: boolean
  loadAttachment: (url: string) => Promise<Blob>
  onView: () => void
  onRemove: () => void
}) {
  const { name, url, size, addedOn } = attachment
  const download = useDownload(loadAttachment)
  const icon = <FileIcon name={name} />
  const save = () => {
    if (!download.isPending) download.mutate(attachment)
  }

  return (
    <li className={cn(row, 'hover:bg-muted has-focus-visible:bg-muted')}>
      <button
        type="button"
        onClick={kindOf(name) === 'image' ? onView : save}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1.25 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Thumbnail>
          {hasThumbnail(attachment) ? <AttachmentImage url={url} alt="" loadAttachment={loadAttachment} loading={icon} failed={icon} className="size-full object-cover" /> : icon}
        </Thumbnail>
        <span className="min-w-0 flex-1">
          <FileName name={name} />
          <span className="block truncate text-xs text-muted-foreground">
            {download.isPending ? 'Downloading…' : [size !== undefined && formatSize(size), addedOn && formatDate(addedOn)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      <span className={cn('flex shrink-0', !download.isPending && onHover)}>
        <RowButton action="Download" name={name} icon={download.isPending ? LoaderCircle : Download} spin={download.isPending} onClick={save} />
        {editable && <RowButton action="Remove" name={name} icon={Trash2} onClick={onRemove} />}
      </span>
    </li>
  )
}

function UploadRow({ upload, onRetry, onDismiss }: { upload: Upload; onRetry: () => void; onDismiss: () => void }) {
  const { file, status, progress, error, canRetry } = upload
  const percent = Math.round(progress * 100)
  return (
    <li className={row}>
      <span className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1.25">
        <Thumbnail>
          <FileIcon name={file.name} />
        </Thumbnail>
        <span className="min-w-0 flex-1">
          <FileName name={file.name} />
          {status === 'failed' ? (
            <span role="alert" className="block text-xs text-destructive">
              {error}
            </span>
          ) : (
            <span role="progressbar" aria-label={`Uploading "${file.name}"`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="my-1.5 block h-1 overflow-hidden rounded-full bg-input">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-150" style={{ width: `${percent}%` }} />
            </span>
          )}
        </span>
      </span>
      {canRetry && status === 'failed' && <RowButton action="Try again" name={file.name} icon={RotateCw} onClick={onRetry} />}
      {/* The link is a short write that can't be called back. */}
      {status !== 'linking' && <RowButton action={status === 'failed' ? 'Dismiss' : 'Cancel'} name={file.name} icon={X} onClick={onDismiss} />}
    </li>
  )
}

// The item's files, in the column with its properties (option B in design/item-attachments-options.html).
export function Attachments({
  attachments,
  files,
  editable,
  loadAttachment,
}: {
  attachments: Attachment[]
  files: ReturnType<typeof useAttachments>
  editable: boolean
  loadAttachment: (url: string) => Promise<Blob>
}) {
  const section = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [viewing, setViewing] = useState<string>()
  const images = attachments.filter(({ name }) => kindOf(name) === 'image')
  const isEmpty = attachments.length === 0 && files.uploads.length === 0
  const pick = () => input.current?.click()

  if (isEmpty && !editable) return null
  return (
    <section ref={section} tabIndex={-1} aria-label="Attachments" className="flex flex-col border-t pt-3 outline-none md:min-h-0 md:flex-1">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={({ target }) => {
          files.add([...(target.files ?? [])])
          // So the same file can be picked again.
          target.value = ''
        }}
      />
      {isEmpty ? (
        <div className="px-2 pb-3">
          <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={pick}>
            <Paperclip />
            Attach files
          </Button>
        </div>
      ) : (
        <>
          <div className="flex min-h-7 items-center gap-1.5 pr-3 pl-4">
            <h3 className="font-semibold">Attachments</h3>
            {attachments.length > 0 && <span className="text-muted-foreground">{attachments.length}</span>}
            {editable && (
              <Button variant="ghost" size="icon-sm" aria-label="Attach files" title="Attach files" className="ml-auto text-muted-foreground" onClick={pick}>
                <Plus />
              </Button>
            )}
          </div>
          <ul className="px-4 pt-1 pb-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
            {files.uploads.map((upload) => (
              <UploadRow key={upload.id} upload={upload} onRetry={() => files.retry(upload)} onDismiss={() => files.dismiss(upload)} />
            ))}
            {attachments.map((attachment) => (
              <AttachmentRow
                key={attachment.url}
                attachment={attachment}
                editable={editable}
                loadAttachment={loadAttachment}
                onView={() => setViewing(attachment.url)}
                onRemove={() => {
                  files.remove(attachment)
                  // The button goes with its row, and the focus must stay in the dialog.
                  section.current?.focus()
                }}
              />
            ))}
          </ul>
        </>
      )}
      <ImageViewer images={images} url={viewing} loadAttachment={loadAttachment} onView={setViewing} />
    </section>
  )
}
