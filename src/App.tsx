import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from './components/layout/AppSidebar.tsx'
import { SiteHeader } from './components/layout/SiteHeader.tsx'
import { AvatarLoaderContext } from './components/person/use-avatar.ts'
import { connection } from './config.ts'
import { AzureDevOpsError, createClient, type Iteration } from './lib/azure-devops.ts'
import { loadSidebarWidth, saveSidebarWidth } from './lib/sidebar-width.ts'
import { isSameTeam, loadSelectedTeam, saveLastTeam, saveSelectedTeam, type TeamRef } from './lib/teams.ts'
import { PatTokenProvider } from './lib/token-provider.ts'
import { lastSiblingId, loadBacklog } from './pages/backlog/backlog-api.ts'
import { NewItemDialog, type NewItemDraft } from './pages/backlog/create/NewItemDialog.tsx'
import { useCreateItem } from './pages/backlog/create/use-create-item.ts'
import { loadColumnSettings, saveColumnSettings, type ColumnSettings } from './pages/backlog/table/backlog-columns.ts'
import { emptyFilter } from './pages/backlog/filter/backlog-filter.ts'
import type { BacklogItem, BacklogNode } from './pages/backlog/backlog-tree.ts'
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
import { loadHome } from './pages/home/home-api.ts'
import { Home } from './pages/home/Home.tsx'
import { Plan } from './pages/plan/Plan.tsx'
import { sprintsKey } from './pages/sprints/sprints-api.ts'
import { Sprints } from './pages/sprints/Sprints.tsx'

const tokens = new PatTokenProvider()
const noIterations: Iteration[] = []
const homeStaleTime = 60 * 60 * 1000

// No router (D17): the app starts on the backlog, and the logo opens the home page (D64).
// The sidebar switches between the backlog, the delivery plan and the sprints.
type Page = 'home' | 'backlog' | 'plan' | 'sprints'

export default function App() {
  const queryClient = useQueryClient()
  const [signedIn, setSignedIn] = useState(() => tokens.hasToken())
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth)
  // The team the app starts on counts as opened, for the home page (D66).
  const [team, setTeam] = useState(() => {
    const selected = loadSelectedTeam()
    saveLastTeam(selected)
    return selected
  })
  const [page, setPage] = useState<Page>('backlog')
  // A copy of the row, so the dialog stays open if a refresh drops the item from the tree.
  const [openItem, setOpenItem] = useState<BacklogItem>()
  // The item being made in the new-item dialog, before it exists (D63).
  const [newItem, setNewItem] = useState<NewItemDraft>()
  // Filters are per visit and per team; columns are kept in the browser for all teams (D51).
  const [filter, setFilter] = useState(emptyFilter)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [columnSettings, setColumnSettings] = useState(loadColumnSettings)
  const scrollContainer = useRef<HTMLDivElement>(null)
  const client = useMemo(() => createClient(tokens, { organization: connection.organization, ...team }), [team])
  const sprintsFetching = useIsFetching({ queryKey: sprintsKey(client) })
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

  const home = useQuery({
    queryKey: ['home'],
    queryFn: () => loadHome(client),
    enabled: signedIn && page === 'home',
    staleTime: homeStaleTime,
  })

  const iterations = useIterations(client, signedIn)
  const createItem = useCreateItem(client, backlog.data?.createDefaults, backlog.data?.orderField)

  function startNew(type: string, parent?: BacklogNode) {
    setOpenItem(undefined)
    setNewItem({ type, parent })
  }

  // Once made, the item opens in the item dialog, where the rest is edited in place.
  function create(draft: NewItemDraft, title: string) {
    if (!backlog.data) return
    const lastSibling = lastSiblingId(backlog.data.tree, draft.parent, draft.type)
    createItem.mutate(
      { type: draft.type, title, parent: draft.parent?.id, lastSiblingId: lastSibling },
      {
        onSuccess: ({ item }) => {
          setNewItem(undefined)
          setOpenItem(item)
        },
      },
    )
  }

  const rejected = backlog.error instanceof AzureDevOpsError && backlog.error.status === 401

  const refresh = {
    home: { label: 'Refresh projects', fetching: home.isFetching, run: () => home.refetch() },
    backlog: { label: 'Refresh backlog', fetching: backlog.isFetching, run: () => backlog.refetch() },
    plan: {
      label: 'Refresh plan',
      fetching: backlog.isFetching || iterations.isFetching,
      run: () => Promise.all([backlog.refetch(), iterations.refetch(), queryClient.invalidateQueries({ queryKey: ['plan-milestones'] })]),
    },
    sprints: {
      label: 'Refresh sprints',
      fetching: iterations.isFetching || sprintsFetching > 0,
      run: () => Promise.all([iterations.refetch(), queryClient.invalidateQueries({ queryKey: sprintsKey(client) })]),
    },
  }[page]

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

  function goHome() {
    setOpenItem(undefined)
    setNewItem(undefined)
    setPage('home')
  }

  function openProject(next: TeamRef) {
    if (isSameTeam(next, team)) saveLastTeam(next)
    else changeTeam(next)
    setPage('backlog')
  }

  function changeTeam(next: TeamRef) {
    saveSelectedTeam(next)
    saveLastTeam(next)
    undo.clear()
    setOpenItem(undefined)
    setNewItem(undefined)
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
        <SiteHeader
          client={client}
          home={page === 'home'}
          refreshLabel={refresh.label}
          refreshing={refresh.fetching}
          onRefresh={() => void refresh.run()}
          onHome={goHome}
          onSignOut={signOut}
        />
        {page === 'home' ? (
          <main className="min-h-0 flex-1 overflow-auto border-t bg-background md:mx-4 md:mb-2 md:rounded-lg md:border md:shadow-sm">
            <Home client={client} projects={home} onOpen={openProject} />
          </main>
        ) : (
          <div className="flex min-h-0 flex-1">
            <AppSidebar
              client={client}
              team={team}
              page={page}
              onNavigate={setPage}
              onTeamChange={changeTeam}
              width={sidebarWidth}
              onWidthChange={changeSidebarWidth}
            />
            <SidebarInset className="min-h-0 min-w-0 bg-transparent md:peer-data-[variant=inset]:mt-0 md:peer-data-[variant=inset]:mr-6 md:peer-data-[variant=inset]:shadow-none">
              {page === 'sprints' ? (
                <>
                  <h1 className="sr-only">Sprints</h1>
                  <Sprints key={client.teamKey.join('/')} client={client} />
                </>
              ) : page === 'plan' ? (
                <>
                  <h1 className="sr-only">Delivery plan</h1>
                  {(backlog.isPending || iterations.isPending) && <p className="p-3 text-muted-foreground">Loading the plan…</p>}
                  {(backlog.isError || iterations.isError) && (
                    <p role="alert" className="p-3">
                      Could not load the plan: {(backlog.error ?? iterations.error)?.message}
                    </p>
                  )}
                  {backlog.data && iterations.data && (
                    <Plan
                      key={client.teamKey.join('/')}
                      client={client}
                      backlog={backlog.data}
                      iterations={iterations.data}
                      onOpen={setOpenItem}
                    />
                  )}
                </>
              ) : (
              <>
              <h1 className="sr-only">Backlog</h1>
              <div className="flex h-11 shrink-0 items-center gap-1 px-3 md:px-0">
                {backlog.data && (
                  <>
                    {backlog.data.topType && (
                      <Button className="mr-1" onClick={() => startNew(backlog.data.topType as string)}>
                        <Plus />
                        New {backlog.data.topType}
                      </Button>
                    )}
                    <BacklogFilterToggle open={filtersOpen} filter={filter} onOpenChange={setFiltersOpen} />
                    <BacklogColumnsMenu columns={backlog.data.columns} settings={columnSettings} onChange={changeColumns} />
                  </>
                )}
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t bg-background md:rounded-lg md:border md:shadow-sm">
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
                      childTypes={backlog.data.childTypes}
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
                      onAdd={(parent, type) => startNew(type, parent)}
                    />
                  )}
                </div>
              </div>
              </>
              )}
            </SidebarInset>
          </div>
        )}
        {newItem && backlog.data && (
          <NewItemDialog
            key={`${newItem.type}/${newItem.parent?.id ?? 'top'}`}
            draft={newItem}
            defaults={backlog.data.createDefaults}
            client={client}
            creating={createItem.isPending}
            onCreate={(title) => create(newItem, title)}
            onClose={() => setNewItem(undefined)}
          />
        )}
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
