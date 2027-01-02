import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Outlet, useMatches, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from './components/layout/AppSidebar.tsx'
import { SiteHeader } from './components/layout/SiteHeader.tsx'
import { AvatarLoaderContext } from './components/person/use-avatar.ts'
import { AzureDevOpsError, createClient, type Iteration } from './lib/azure-devops.ts'
import { loadSidebarOpen, loadSidebarWidth, saveSidebarOpen, saveSidebarWidth } from './lib/sidebar-width.ts'
import { loadSelectedTeam, saveLastTeam, saveSelectedTeam, type TeamRef } from './lib/teams.ts'
import { getSession } from './lib/host.ts'
import type { StateCategories } from './lib/presentation.ts'
import { lastSiblingId, loadBacklog, reasonOf } from './pages/backlog/backlog-api.ts'
import { NewItemDialog, type NewItemDraft } from './pages/backlog/create/NewItemDialog.tsx'
import { useCreateItem } from './pages/backlog/create/use-create-item.ts'
import { loadColumnSettings, saveColumnSettings, type ColumnSettings } from './pages/backlog/table/backlog-columns.ts'
import { emptyFilter } from './pages/backlog/filter/backlog-filter.ts'
import type { BacklogItem, BacklogNode } from './pages/backlog/backlog-tree.ts'
import { StateCategoriesContext } from './pages/backlog/state-categories.ts'
import { Backlog } from './pages/backlog/Backlog.tsx'
import { PageHeader } from './components/layout/PageHeader.tsx'
import { BacklogColumnsMenu } from './pages/backlog/table/BacklogColumnsMenu.tsx'
import { BacklogFilterBar, BacklogFilterToggle } from './pages/backlog/filter/BacklogFilterBar.tsx'
import { ItemDialog } from './pages/backlog/item-dialog/ItemDialog.tsx'
import { useEditItems } from './pages/backlog/edit/use-edit-items.ts'
import { useIterations } from './pages/backlog/item-dialog/use-item-details.ts'
import type { UndoEntry } from './pages/backlog/undo/undo.ts'
import { useDeleteItems } from './pages/backlog/delete/use-delete-items.ts'
import { levelsOf } from './pages/backlog/move/backlog-move.ts'
import { useMoveItem } from './pages/backlog/move/use-move-item.ts'
import { useUndo } from './pages/backlog/undo/use-undo.ts'
import { SignIn } from './pages/sign-in/SignIn.tsx'
import { loadHome } from './pages/home/home-api.ts'
import { Home } from './pages/home/Home.tsx'
import { Plan } from './pages/plan/Plan.tsx'
import type { BarLook } from './pages/plan/plan-colours.ts'
import type { Snap } from './pages/plan/plan-layout.ts'
import { loadBarLook, loadSnap, saveBarLook, saveSnap } from './pages/plan/plan-storage.ts'
import { usePlanDates } from './pages/plan/use-plan-dates.ts'
import { usePlanLayout } from './pages/plan/use-plan-layout.ts'
import { Settings } from './pages/settings/Settings.tsx'
import { Sprints } from './pages/sprints/Sprints.tsx'
import { useMoveSprintItem } from './pages/taskboard/list/use-move-sprint-item.ts'
import { Taskboard } from './pages/taskboard/Taskboard.tsx'
import type { Page, TaskboardView } from './router.tsx'

const noIterations: Iteration[] = []
const noTree: BacklogNode[] = []
const noCategories: StateCategories = {}
const homeStaleTime = 60 * 60 * 1000

const pagePaths = {
  backlog: '/$project/$team/backlog',
  taskboard: '/$project/$team/taskboard',
  taskboardList: '/$project/$team/taskboard/list',
  taskboardCapacity: '/$project/$team/taskboard/capacity',
  taskboardBurndown: '/$project/$team/taskboard/burndown',
  plan: '/$project/$team/plan',
  sprints: '/$project/$team/sprints',
  settings: '/$project/$team/settings',
} as const

// The page and the team come from the address (D80): /<project>/<team>/backlog,
// /taskboard (or its list, /taskboard/list), /plan, /sprints or /settings. The app starts on the backlog, and the logo opens the home
// page at /projects (D64). The home page has no team in its address, so it uses
// the team chosen last. An unknown address matches no page; the router's
// not-found component then sends it to /, so its words are never taken as a team.
export default function App() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  // Outside Azure DevOps you sign in with a PAT; inside it, Azure DevOps signs you in (D84).
  const { tokens, pat, connection } = getSession()
  const [signedIn, setSignedIn] = useState(() => !pat || pat.hasToken())
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth)
  const [sidebarOpen, setSidebarOpen] = useState(loadSidebarOpen)
  const matchedPage = useMatches({ select: (matches) => matches.at(-1)?.staticData.page })
  const page: Page = matchedPage ?? 'backlog'
  const view: TaskboardView = useMatches({ select: (matches) => matches.at(-1)?.staticData.view }) ?? 'board'
  const teamInUrl = matchedPage !== undefined && matchedPage !== 'home'
  const { project = '', team: teamName = '' } = useParams({ strict: false })
  const { sprint: sprintAddress } = useSearch({ strict: false })
  const team = useMemo<TeamRef>(
    () => (teamInUrl && project && teamName ? { project, team: teamName } : loadSelectedTeam()),
    [teamInUrl, project, teamName],
  )
  // A copy of the row, so the dialog stays open if a refresh drops the item from the tree.
  const [openItem, setOpenItem] = useState<BacklogItem>()
  // The item being made in the new-item dialog, before it exists (D63).
  const [newItem, setNewItem] = useState<NewItemDraft>()
  // Filters are per visit and per team; columns are kept in the browser for all teams (D51).
  const [filter, setFilter] = useState(emptyFilter)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [columnSettings, setColumnSettings] = useState(loadColumnSettings)
  // Chosen on the Settings page, used by the delivery plan (D95, D102).
  const [snap, setSnap] = useState(loadSnap)
  const [barLook, setBarLook] = useState(loadBarLook)
  const scrollContainer = useRef<HTMLDivElement>(null)
  const client = useMemo(() => createClient(tokens, { organization: connection.organization, ...team }), [tokens, connection.organization, team])
  const teamKey = `${team.project}/${team.team}`
  // Ctrl+Z undoes deletes, right-click edits, moves and drops on the delivery plan (D98),
  // for this team and visit (D62).
  const undo = useUndo(runUndo)
  const moveItem = useMoveItem(client, undo)
  const moveSprintItem = useMoveSprintItem(client, undo)
  const editItems = useEditItems(client, undo)
  const deleteItems = useDeleteItems(client, undo)
  const planLayout = usePlanLayout(client, signedIn && page === 'plan')
  const planDates = usePlanDates(client)

  // Leaving a page or team, also with Back or a typed address, closes the dialogs;
  // a new team also starts with no filter (D51).
  const [shown, setShown] = useState({ teamKey, page })
  if (shown.teamKey !== teamKey || shown.page !== page) {
    setShown({ teamKey, page })
    setOpenItem(undefined)
    setNewItem(undefined)
    if (shown.teamKey !== teamKey) setFilter(emptyFilter)
  }

  // The team shown is the team chosen, and counts as opened for the home page,
  // the team the app starts on included (D66). A new team empties the undo stack (D62).
  const undoneTeam = useRef(teamKey)
  useEffect(() => {
    saveSelectedTeam(team)
    saveLastTeam(team)
    if (undoneTeam.current === teamKey) return
    undoneTeam.current = teamKey
    undo.clear()
    scrollContainer.current?.scrollTo({ top: 0 })
  }, [team, teamKey, undo])

  function runUndo(entry: UndoEntry) {
    if (entry.kind === 'edit') return editItems.mutateAsync({ changes: entry.changes, isUndo: true })
    if (entry.kind === 'move') return moveItem.mutateAsync({ undo: entry.moves })
    if (entry.kind === 'sprint-move') return moveSprintItem.mutateAsync({ sprint: entry.sprint, undo: entry.moves })
    if (entry.kind === 'plan') return undoPlan(entry)
    return deleteItems.restore.mutateAsync(entry.items)
  }

  async function undoPlan({ layout, saved }: Extract<UndoEntry, { kind: 'plan' }>) {
    const changes = await saved
    planLayout.restore(layout)
    await planDates.mutateAsync({ changes, kind: 'undo' })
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
  // Stable while the types are, since every backlog row sets up its drag with it.
  const backlogTypes = backlog.data?.types
  const backlogLevels = useMemo(() => levelsOf(backlogTypes ?? []), [backlogTypes])
  const createItem = useCreateItem(client, backlog.data?.createDefaults, backlog.data?.orderField)

  function startNew(type: string, parent?: BacklogNode, iteration?: string) {
    setOpenItem(undefined)
    setNewItem({ type, parent, iteration })
  }

  // Once made, the item opens in the item dialog, where the rest is edited in place.
  function create(draft: NewItemDraft, title: string) {
    if (!backlog.data) return
    const lastSibling = lastSiblingId(backlog.data.tree, draft.parent, draft.type)
    createItem.mutate(
      { type: draft.type, title, parent: draft.parent?.id, iteration: draft.iteration, lastSiblingId: lastSibling },
      {
        onSuccess: ({ item }) => {
          setNewItem(undefined)
          setOpenItem(item)
        },
      },
    )
  }

  const rejected = backlog.error instanceof AzureDevOpsError && backlog.error.status === 401

  function signIn(token: string) {
    pat?.save(token)
    setSignedIn(true)
    void queryClient.resetQueries({ queryKey: ['backlog'] })
  }

  function signOut() {
    tokens.clear()
    undo.clear()
    queryClient.clear()
    setSignedIn(false)
  }

  function openProject(next: TeamRef) {
    void navigate({ to: pagePaths.backlog, params: { project: next.project, team: next.team } })
  }

  const viewPaths = {
    board: pagePaths.taskboard,
    list: pagePaths.taskboardList,
    capacity: pagePaths.taskboardCapacity,
    burndown: pagePaths.taskboardBurndown,
  }

  // The current page of the new team, on the same tab.
  function changeTeam(next: TeamRef) {
    const to = page === 'home' ? pagePaths.backlog : page === 'taskboard' ? viewPaths[view] : pagePaths[page]
    void navigate({ to, params: { project: next.project, team: next.team } })
  }

  function changeView(next: TaskboardView) {
    void navigate({ to: viewPaths[next], params: { project: team.project, team: team.team }, search: { sprint: sprintAddress } })
  }

  function changeSprint(address: string) {
    void navigate({ to: viewPaths[view], params: { project: team.project, team: team.team }, search: { sprint: address } })
  }

  function changeColumns(next: ColumnSettings) {
    setColumnSettings(next)
    saveColumnSettings(next)
  }

  function changeSnap(next: Snap) {
    setSnap(next)
    saveSnap(next)
  }

  function changeBarLook(next: BarLook) {
    setBarLook(next)
    saveBarLook(next)
  }

  function changeSidebarWidth(width: number) {
    setSidebarWidth(width)
    saveSidebarWidth(width)
  }

  function changeSidebarOpen(open: boolean) {
    setSidebarOpen(open)
    saveSidebarOpen(open)
  }

  if (!matchedPage) return <Outlet />
  if (!pat && rejected) return <AccessRefused />
  if (!signedIn || rejected) return <SignIn expired={rejected} onSubmit={signIn} />

  return (
    <AvatarLoaderContext value={client.avatar}>
      <StateCategoriesContext value={backlog.data?.stateCategories ?? noCategories}>
        <SidebarProvider
          open={sidebarOpen}
          onOpenChange={changeSidebarOpen}
          className="h-svh flex-col [--header-height:3rem]"
          style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
        >
          <SiteHeader
            client={client}
            team={team}
            home={page === 'home'}
            onSignOut={pat ? signOut : undefined}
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
                onTeamChange={changeTeam}
                width={sidebarWidth}
                onWidthChange={changeSidebarWidth}
              />
              <SidebarInset className="min-h-0 min-w-0 bg-transparent md:peer-data-[variant=inset]:mt-0 md:peer-data-[variant=inset]:mr-6 md:peer-data-[variant=inset]:shadow-none">
                {page === 'settings' ? (
                  <Settings snap={snap} onSnapChange={changeSnap} barLook={barLook} onBarLookChange={changeBarLook} />
                ) : page === 'sprints' ? (
                  <Sprints key={client.teamKey.join('/')} client={client} />
                ) : page === 'taskboard' ? (
                  <Taskboard
                    key={client.teamKey.join('/')}
                    client={client}
                    backlogTree={backlog.data?.tree ?? noTree}
                    view={view}
                    onViewChange={changeView}
                    sprintAddress={sprintAddress}
                    onSprintChange={changeSprint}
                    onDeleteTask={(task) => deleteItems.remove.mutate([{ id: task.id, parent: task.parent, title: task.title }])}
                    onListMove={(sprint, move) => moveSprintItem.mutate({ sprint: { id: sprint.id, path: sprint.path }, move })}
                    onListEdit={(changes) => editItems.mutate({ changes })}
                    onListDelete={deleteItems.remove.mutate}
                  />
                ) : page === 'plan' ? (
                  <>
                    {!(backlog.data && iterations.data && planLayout.loaded) && <PageHeader title="Delivery plan" />}
                    {(backlog.isPending || iterations.isPending || (!planLayout.loaded && !planLayout.error)) && (
                      <p className="p-3 text-muted-foreground">Loading the plan…</p>
                    )}
                    {(backlog.isError || iterations.isError || planLayout.error) && (
                      <p role="alert" className="p-3">
                        Could not load the plan: {reasonOf(backlog.error ?? iterations.error ?? planLayout.error)}
                      </p>
                    )}
                    {backlog.data && iterations.data && planLayout.loaded && (
                      <Plan
                        key={client.teamKey.join('/')}
                        client={client}
                        backlog={backlog.data}
                        iterations={iterations.data}
                        snap={snap}
                        barLook={barLook}
                        kept={planLayout}
                        undo={undo}
                        onOpen={setOpenItem}
                        onNew={(type, parent) => startNew(type, parent, backlog.data.backlogIteration)}
                        created={createItem.data?.item}
                      />
                    )}
                  </>
                ) : (
                <>
                <PageHeader
                  title="Backlog"
                  actions={
                    backlog.data?.topType && (
                      <Button onClick={() => startNew(backlog.data.topType as string)}>
                        <Plus />
                        New {backlog.data.topType}
                      </Button>
                    )
                  }
                  toolbar={
                    backlog.data && (
                      <>
                        <BacklogFilterToggle open={filtersOpen} filter={filter} onOpenChange={setFiltersOpen} />
                        <BacklogColumnsMenu columns={backlog.data.columns} settings={columnSettings} onChange={changeColumns} />
                      </>
                    )
                  }
                />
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
                        Could not load the backlog: {reasonOf(backlog.error)}
                      </p>
                    )}
                    {backlog.data && (
                      <Backlog
                        key={client.teamKey.join('/')}
                        tree={backlog.data.tree}
                        levelOf={backlogLevels}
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
      </StateCategoriesContext>
    </AvatarLoaderContext>
  )
}

// Inside Azure DevOps there is no PAT to fix, so a refusal only offers a reload.
function AccessRefused() {
  return (
    <main className="grid h-svh place-items-center p-6 text-center">
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-medium">Azure DevOps refused SprintWorks access</h1>
        <p className="text-muted-foreground">Reload the page. If this keeps happening, ask an organization admin to check the SprintWorks extension.</p>
      </div>
    </main>
  )
}
