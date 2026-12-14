import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { teamInitials } from '../../lib/teams.ts'
import { useProjectPicture, type PictureClient } from './use-project-picture.ts'

// A steady hue per project, so its initials keep their colour between visits.
function hue(name: string) {
  let hash = 7
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360
  return hash
}

interface ProjectPictureProps {
  client: PictureClient
  project: { id: string; name: string }
  className?: string
}

// The default team's picture, contained over a blurred copy of itself so logos
// and photos both fit any card shape. Without one: the initials on a soft colour.
export function ProjectPicture({ client, project, className }: ProjectPictureProps) {
  const { url, settled } = useProjectPicture(client, project.id)

  return (
    <div aria-hidden="true" className={cn('relative overflow-hidden bg-muted [container-type:size]', className)}>
      {url ? (
        <>
          <img src={url} alt="" className="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-xl" />
          <img src={url} alt="" className="absolute inset-0 size-full object-contain" />
        </>
      ) : (
        settled && (
          <span
            style={{ '--h': hue(project.name) } as CSSProperties}
            className="absolute inset-0 grid place-items-center bg-[hsl(var(--h)_50%_91%)] text-[length:34cqmin] font-semibold tracking-tight text-[hsl(var(--h)_45%_34%)] dark:bg-[hsl(var(--h)_22%_24%)] dark:text-[hsl(var(--h)_55%_76%)]"
          >
            {teamInitials(project.name)}
          </span>
        )
      )}
    </div>
  )
}
