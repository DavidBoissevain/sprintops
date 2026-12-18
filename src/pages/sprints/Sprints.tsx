import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { todayOf } from '../../lib/sprint-dates.ts'
import { ProjectSprints } from './ProjectSprints.tsx'
import { loadSprints, sprintsKey } from './sprints-api.ts'
import { foldCount } from './sprints-logic.ts'
import { TeamSprints } from './TeamSprints.tsx'

type Tab = 'project' | 'teams'

// The project's sprints, in two tabs (D77): "Project sprints" makes, edits and
// deletes them; "Team sprints" ticks which team uses which. It always opens on the
// first tab.
export function Sprints({ client }: { client: AzureDevOpsClient }) {
  const today = todayOf()
  const data = useQuery({ queryKey: sprintsKey(client), queryFn: () => loadSprints(client) })
  const [tab, setTab] = useState<Tab>('project')
  const [showEarlier, setShowEarlier] = useState(false)
  // The sprint Team sprints scrolls to and lights up, with a count so the same one can
  // be asked for twice.
  const [focus, setFocus] = useState<{ id: string; times: number }>()

  const rows = useMemo(() => data.data?.sprints ?? [], [data.data])
  const folded = foldCount(rows, today)

  function assign(id: string) {
    const index = rows.findIndex((row) => row.id === id)
    if (index >= 0 && index < folded) setShowEarlier(true)
    setFocus((current) => ({ id, times: (current?.times ?? 0) + 1 }))
    setTab('teams')
  }

  const shared = { rows, data: data.data, today, folded, showEarlier, onShowEarlier: setShowEarlier }

  return (
    <Tabs value={tab} onValueChange={(value: Tab) => setTab(value)} className="min-h-0 flex-1 gap-0">
      <TabsList variant="line" className="h-10 w-full justify-start gap-5 border-b px-3 md:px-0">
        {[
          ['project', 'Project sprints'],
          ['teams', 'Team sprints'],
        ].map(([value, label]) => (
          <TabsTrigger key={value} value={value} className="flex-none cursor-pointer px-0.5 after:bg-primary">
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {data.isError && (
        <p role="alert" className="p-3">
          Could not load the project's sprints: {data.error.message}
        </p>
      )}
      {data.isPending && <p className="p-3 text-muted-foreground">Loading the project's sprints…</p>}
      {data.data && (
        <>
          <TabsContent value="project" className="flex min-h-0 flex-col">
            <ProjectSprints {...shared} data={data.data} client={client} onAssign={assign} />
          </TabsContent>
          <TabsContent value="teams" className="flex min-h-0 flex-col">
            <TeamSprints {...shared} data={data.data} client={client} focus={focus} />
          </TabsContent>
        </>
      )}
    </Tabs>
  )
}
