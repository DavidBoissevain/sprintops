import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from './components/layout/AppSidebar.tsx'
import { SiteHeader } from './components/layout/SiteHeader.tsx'
import { AvatarLoaderContext } from './components/person/use-avatar.ts'
import { connection } from './config.ts'
import { AzureDevOpsError, createClient, type Iteration } from './lib/azure-devops.ts'
import { loadSidebarWidth, saveSidebarWidth } from './lib/sidebar-width.ts'
import { loadSelectedTeam, saveSelectedTeam, type TeamRef } from './lib/teams.ts'
import { PatTokenProvider } from './lib/token-provider.ts'
import { loadBacklog } from './pages/backlog/backlog-api.ts'
import { loadColumnSettings, saveColumnSettings, type ColumnSettings } from './pages/backlog/table/backlog-columns.ts'
import { emptyFilter } from './pages/backlog/filter/backlog-filter.ts'
import type { BacklogItem } from './pages/backlog/backlog-tree.ts'
import { Backlog } from './pages/backlog/Backlog.tsx'
import { BacklogColumnsMenu } from './pages/backlog/table/BacklogColumnsMenu.tsx'
import { BacklogFilterBar, BacklogFilterToggle } from './pages/backlog/filter/BacklogFilterBar.tsx'
import { ItemDialog } from './pages/backlog/item-dialog/ItemDialog.tsx'
import { useEditItems } from './pages/backlog/edit/use-edit-items.ts'
import { useIterations } from './pages/backlog/item-dialog/use-item-details.ts'
import type { UndoEntry } from './pages/backlog/undo/undo.ts'
import { useDeleteItems } from './pages/backlog/delete/use-delete-items.ts'
import { useMoveItem } from './pages/backlog/move/use-move-item.ts'
import { useUndo } from './pages/backlog/undo/use-undo.ts'
import { SignIn } from './pages/sign-in/SignIn.tsx'

const tokens = new PatTokenProvider()
const noIterations: Iteration[] = []

export default function App() {
  const queryClient = useQueryClient()
  const [signedIn, setSignedIn] = useState(() => tokens.hasToken())
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth)
  const [team, setTeam] = useState(loadSelectedTeam)
  // A copy of the row, so the dialog stays open if a refresh drops the item from the tree.
  const [openItem, setOpenItem] = useState<BacklogItem>()
  // Filters are per visit and per team; columns are kept in the browser for all teams (D51).
  const [filter, setFilter] = useState(emptyFilter)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [columnSettings, setColumnSettings] = useState(loadColumnSettings)
  const scrollContainer = useRef<HTMLDivElement>(null)
  const client = useMemo(() => createClient(tokens, { organization: connection.organization, ...team }), [team])
  // Ctrl+Z undoes deletes, right-click edits and moves, for this team and visit (D62).
  const undo = useUndo(runUndo)
  const moveItem = useMoveItem(client, undo)
  const editItems = useEditItems(client, undo)
  const deleteItems = useDeleteItems(client, undo)

  function runUndo(entry: UndoEntry) {
    if (entry.kind === 'edit') return editItems.mutateAsync({ changes: entry.changes, isUndo: true })
    if (entry.kind === 'move') return moveItem.mutateAsync({ undo: entry.moves })
    return deleteItems.restore.mutateAsync(entry.items)
  }

  const backlog = useQuery({
    queryKey: ['backlog', ...client.teamKey],
    queryFn: () => loadBacklog(client),
    enabled: signedIn,
  })

  const iterations = useIterations(client, signedIn)

  const rejected = backlog.error instanceof AzureDevOpsError && backlog.error.status === 401

  function signIn(pat: string) {
    tokens.save(pat)
    setSignedIn(true)
    void queryClient.resetQueries({ queryKey: ['backlog'] })
  }

  function signOut() {
    tokens.clear()
    undo.clear()
    queryClient.clear()
    setSignedIn(false)
  }

  function changeTeam(next: TeamRef) {
    saveSelectedTeam(next)
    undo.clear()
    setOpenItem(undefined)
    setFilter(emptyFilter)
    setTeam(next)
    scrollContainer.current?.scrollTo({ top: 0 })
  }

  function changeColumns(next: ColumnSettings) {
    setColumnSettings(next)
    saveColumnSettings(next)
  }

  function changeSidebarWidth(width: number) {
    setSidebarWidth(width)
    saveSidebarWidth(width)
  }

  if (!signedIn || rejected) return <SignIn expired={rejected} onSubmit={signIn} />

  return (
    <AvatarLoaderContext value={client.avatar}>
      <SidebarProvider
        className="h-svh flex-col [--header-height:3rem]"
        style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
      >
        <SiteHeader refreshing={backlog.isFetching} onRefresh={() => backlog.refetch()} />
        <div className="flex min-h-0 flex-1">
          <AppSidebar
            client={client}
            team={team}
            onTeamChange={changeTeam}
            width={sidebarWidth}
            onWidthChange={changeSidebarWidth}
            onSignOut={signOut}
          />
          <SidebarInset className="min-h-0 min-w-0 overflow-hidden border-t md:peer-data-[variant=inset]:mt-0 md:peer-data-[variant=inset]:rounded-lg md:peer-data-[variant=inset]:border">
            <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
              <h1 className="mr-auto font-medium">Backlog</h1>
              {backlog.data && (
                <>
                  <BacklogFilterToggle open={filtersOpen} filter={filter} onOpenChange={setFiltersOpen} />
                  <BacklogColumnsMenu columns={backlog.data.columns} settings={columnSettings} onChange={changeColumns} />
                </>
              )}
            </div>
            {backlog.data && (
              <BacklogFilterBar
                tree={backlog.data.tree}
                types={backlog.data.types}
                iterations={iterations.data ?? noIterations}
                filter={filter}
                open={filtersOpen}
                onChange={setFilter}
              />
            )}
            <div ref={scrollContainer} className="min-h-0 flex-1 overflow-auto">
              {backlog.isPending && <p className="p-3 text-muted-foreground">Loading the backlog…</p>}
              {backlog.isError && (
                <p role="alert" className="p-3">
                  Could not load the backlog: {backlog.error.message}
                </p>
              )}
              {backlog.data && (
                <Backlog
                  key={client.teamKey.join('/')}
                  tree={backlog.data.tree}
                  types={backlog.data.types}
                  effortField={backlog.data.effortField}
                  columns={backlog.data.columns}
                  settings={columnSettings}
                  filter={filter}
                  onSettingsChange={changeColumns}
                  scrollContainer={scrollContainer}
                  client={client}
                  onMove={(move) => moveItem.mutate({ move })}
                  onEdit={(changes) => editItems.mutate({ changes })}
                  onDelete={deleteItems.remove.mutate}
                  onOpen={setOpenItem}
                />
              )}
            </div>
          </SidebarInset>
        </div>
        {openItem && backlog.data && (
          <ItemDialog
            key={openItem.id}
            item={openItem}
            client={client}
            effortField={backlog.data.effortField}
            tree={backlog.data.tree}
            onClose={() => setOpenItem(undefined)}
          />
        )}
      </SidebarProvider>
    </AvatarLoaderContext>
  )
}
