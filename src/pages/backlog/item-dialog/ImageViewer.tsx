import { ChevronLeft, ChevronRight, Download, X, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { AttachmentImage } from './AttachmentImage.tsx'
import { formatSize, type Attachment } from './attachments.ts'
import { FileName } from './FileName.tsx'
import { useDownload } from './use-download.ts'

// Disabled buttons keep the focus, so the arrow keys still work at the first and last image.
function ViewerButton({ label, icon: Icon, ...props }: { label: string; icon: LucideIcon; disabled?: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      focusableWhenDisabled
      className="text-white hover:bg-white/15 hover:text-white aria-disabled:opacity-30 dark:hover:bg-white/15"
      {...props}
    >
      <Icon className="size-5" />
    </Button>
  )
}

// An image over the whole window. It's a dialog inside the item's, so Escape closes only this one.
export function ImageViewer({
  images,
  url,
  loadAttachment,
  onView,
}: {
  images: Attachment[]
  // The image that shows, or none.
  url: string | undefined
  loadAttachment: (url: string) => Promise<Blob>
  onView: (url: string | undefined) => void
}) {
  const download = useDownload(loadAttachment)
  const index = images.findIndex((image) => image.url === url)
  const image = images.at(index)
  const close = () => onView(undefined)
  const step = (by: number) => {
    const next = images[index + by]
    if (next) onView(next.url)
  }

  if (index < 0 || !image) return null
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        showCloseButton={false}
        className="inset-0 flex h-svh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black/90 p-0 text-[0.8125rem] text-white ring-0 sm:max-w-none"
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}
      >
        <div className="flex items-center gap-1 py-2 pr-2.5 pl-4">
          <DialogTitle className="mr-auto flex min-w-0 gap-3 text-[length:inherit] leading-normal">
            <FileName name={image.name} />
            <span className="shrink-0 font-normal text-white/60">
              {image.size !== undefined && `${formatSize(image.size)} · `}
              {index + 1} of {images.length}
            </span>
          </DialogTitle>
          <ViewerButton label="Download" icon={Download} disabled={download.isPending} onClick={() => download.mutate(image)} />
          <ViewerButton label="Close image" icon={X} onClick={close} />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[3rem_minmax(0,1fr)_3rem] items-center justify-items-center px-2 pb-6">
          <ViewerButton label="Previous image" icon={ChevronLeft} disabled={index === 0} onClick={() => step(-1)} />
          {/* A click beside the image closes it. */}
          <div className="grid size-full min-h-0 place-items-center" onClick={(event) => event.target === event.currentTarget && close()}>
            <AttachmentImage
              key={image.url}
              url={image.url}
              alt={image.name}
              loadAttachment={loadAttachment}
              loading={<p className="text-white/60">Loading…</p>}
              failed={<p role="alert">This image can't be shown. Download it to open it.</p>}
              className="max-h-[calc(100svh-5.5rem)] max-w-full rounded-md object-contain"
            />
          </div>
          <ViewerButton label="Next image" icon={ChevronRight} disabled={index === images.length - 1} onClick={() => step(1)} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
