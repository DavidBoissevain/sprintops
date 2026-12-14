import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { HomeProject } from './home-api.ts'
import { ProjectPicture } from './ProjectPicture.tsx'
import type { PictureClient } from './use-project-picture.ts'

interface ProjectCardProps {
  client: PictureClient
  project: HomeProject
  // Large for your projects: a 16:9 cover with the description. Small for the rest.
  size: 'large' | 'small'
  onOpen: (project: HomeProject) => void
}

export function ProjectCard({ client, project, size, onOpen }: ProjectCardProps) {
  const large = size === 'large'
  return (
    <button
      type="button"
      title={project.name}
      onClick={() => onOpen(project)}
      className="group min-w-0 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card
        size="sm"
        className={cn(
          'gap-0 py-0 text-[length:inherit] transition-[translate,box-shadow] duration-150 group-hover:-translate-y-0.5 group-hover:shadow-lg',
          large ? 'rounded-xl' : 'rounded-lg',
        )}
      >
        <ProjectPicture client={client} project={project} className={large ? 'aspect-video' : 'aspect-[2/1]'} />
        {large ? (
          <div className="flex min-w-0 flex-col gap-0.5 px-3.5 pt-3 pb-3.5">
            <span className="truncate text-sm font-semibold">{project.name}</span>
            <span className="min-h-[1lh] truncate text-muted-foreground">{project.description}</span>
          </div>
        ) : (
          <span className="truncate px-2.5 py-2 font-medium">{project.name}</span>
        )}
      </Card>
    </button>
  )
}
