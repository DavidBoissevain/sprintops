import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { loadLastTeams, type TeamRef } from '../../lib/teams.ts'
import { toasts } from '../../lib/toasts.ts'
import { arrangeProjects, teamToOpen, type HomeProject } from './home-api.ts'
import { ProjectCard } from './ProjectCard.tsx'
import { projectDetailsQuery, type PictureClient } from './use-project-picture.ts'

const largeGrid = 'grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-4'
const smallGrid = 'grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3'

interface HomeProps {
  client: PictureClient
  projects: UseQueryResult<HomeProject[]>
  onOpen: (team: TeamRef) => void
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h2 className="mt-7 mb-3.5 flex items-center gap-2 font-semibold">
        {title}
        <span className="inline-grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-muted px-1.5 text-[0.6875rem] font-medium text-muted-foreground">
          {count}
        </span>
      </h2>
      {children}
    </section>
  )
}

// Option A in design/home-options.html: your projects as cover cards on top, every
// other project as smaller cards below (D64).
export function Home({ client, projects, onOpen }: HomeProps) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const arranged = projects.data && arrangeProjects(projects.data, search, loadLastTeams())

  async function open(project: HomeProject) {
    let defaultTeam: string | undefined
    if (project.myTeams.length === 0) {
      try {
        defaultTeam = (await queryClient.fetchQuery(projectDetailsQuery(client, project.id))).defaultTeam?.name
      } catch (error) {
        toasts.add({ title: `Could not open ${project.name}`, description: (error as Error).message })
        return
      }
    }
    const team = teamToOpen(project, loadLastTeams(), defaultTeam)
    if (team) onOpen(team)
    else toasts.add({ title: `Could not open ${project.name}`, description: 'Azure DevOps gave no team for it.' })
  }

  const card = (project: HomeProject, size: 'large' | 'small') => (
    <ProjectCard key={project.id} client={client} project={project} size={size} onOpen={open} />
  )

  return (
    <div className="mx-auto w-full max-w-[66rem] px-4 py-6 md:px-8 md:py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">Projects</h1>
        <InputGroup className="w-full sm:w-64">
          <InputGroupInput
            value={search}
            placeholder="Find a project…"
            aria-label="Find a project"
            onChange={(event) => setSearch(event.target.value)}
          />
          <InputGroupAddon>
            <Search className="size-3.5" />
          </InputGroupAddon>
        </InputGroup>
      </div>

      {projects.isPending && (
        <div role="status" aria-label="Loading the projects">
          <Skeleton className="mt-8 mb-4 h-4 w-28" />
          <div className={largeGrid}>
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="aspect-[4/3] rounded-xl" />
            ))}
          </div>
          <Skeleton className="mt-8 mb-4 h-4 w-28" />
          <div className={smallGrid}>
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className="aspect-[3/2] rounded-lg" />
            ))}
          </div>
        </div>
      )}

      {projects.isError && (
        <div role="alert" className="flex flex-col items-center gap-1 py-16 text-center">
          <p>Could not load the projects.</p>
          <Button variant="link" size="sm" onClick={() => projects.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {arranged && (
        <>
          {arranged.mine.length > 0 && (
            <Section title="Your projects" count={arranged.mine.length}>
              <div className={largeGrid}>{arranged.mine.map((project) => card(project, 'large'))}</div>
            </Section>
          )}
          {arranged.others.length > 0 && (
            <Section title="Other projects" count={arranged.others.length}>
              <div className={smallGrid}>{arranged.others.map((project) => card(project, 'small'))}</div>
            </Section>
          )}
          {arranged.mine.length + arranged.others.length === 0 && (
            <p className="py-16 text-center text-muted-foreground">
              {search.trim() ? `No project matches “${search.trim()}”` : 'No projects found'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
