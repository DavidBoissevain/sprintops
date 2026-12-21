import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { todayOf } from '../../lib/sprint-dates.ts'
import { Incomplete, ProjectSprints } from './ProjectSprints.tsx'
import { loadSprints, sprintsKey } from './sprints-api.ts'
import { foldCount } from './sprints-logic.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { TeamSprints } from './TeamSprints.tsx'

type Tab = 'project' | 'teams'

// The project's sprints, in two tabs (D77): "Project sprints" makes, edits and
// deletes them; "Team sprints" ticks which team uses which. It always opens on the
// first tab. The tabs sit in the page header's tabs row, as on Taskboard (D79).
export function Sprints({ client }: { client: AzureDevOpsClient }) {
  const today = todayOf()
  const data = useQuery({ queryKey: sprintsKey(client), queryFn: () => loadSprints(client) })
  const [tab, setTab] = useState<Tab>('project')
  const [showEarlier, setShowEarlier] = useState(false)
  const [creating, setCreating] = useState(false)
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
      <PageHeader
        title="Sprints"
        tabs={
          <TabsList variant="line" className="gap-5 px-0">
            {[
              ['project', 'Project sprints'],
              ['teams', 'Team sprints'],
            ].map(([value, label]) => (
              <TabsTrigger key={value} value={value} className="flex-none cursor-pointer px-0.5 after:bg-primary">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        }
        actions={
          data.data && (
            <div className="flex items-center gap-3">
              <Incomplete teams={data.data.incomplete} />
              {tab === 'teams' && (
                <span className="text-xs text-muted-foreground">
                  <kbd className="mr-1 rounded border border-b-2 px-1 font-sans">⇧ Shift</kbd>
                  click to tick a range
                </span>
              )}
              {tab === 'project' && (
                <Button onClick={() => setCreating(true)}>
                  <Plus />
                  New sprints
                </Button>
              )}
            </div>
          )
        }
      />
      {data.isError && (
        <p role="alert" className="p-3">
          Could not load the project's sprints: {reasonOf(data.error)}
        </p>
      )}
      {data.isPending && <p className="p-3 text-muted-foreground">Loading the project's sprints…</p>}
      {data.data && (
        <>
          <TabsContent value="project" className="flex min-h-0 flex-col">
            <ProjectSprints
              {...shared}
              client={client}
              creating={creating}
              onCreatingChange={setCreating}
              onAssign={assign}
            />
          </TabsContent>
          <TabsContent value="teams" className="flex min-h-0 flex-col">
            <TeamSprints {...shared} data={data.data} client={client} focus={focus} />
          </TabsContent>
        </>
      )}
    </Tabs>
  )
}
