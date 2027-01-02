import { createRootRoute, createRoute, createRouter, Navigate, redirect, type RouterHistory } from '@tanstack/react-router'
import App from './App.tsx'
import { isUsableName, loadStartTeam } from './lib/teams.ts'

export type Page = 'home' | 'backlog' | 'taskboard' | 'plan' | 'sprints' | 'settings'
// The taskboard page's tabs: the board, the sprint's list, its capacity or its burndown.
export type TaskboardView = 'board' | 'list' | 'capacity' | 'burndown'

// Every page has its own address, with the team in it (D80). App renders every
// page itself and reads the page from the matched route's staticData.
const rootRoute = createRootRoute({ component: App })

// The app starts on the backlog of the team chosen last (D64), inside Azure
// DevOps in the project it was opened from (D84).
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    const { project, team } = loadStartTeam()
    throw redirect({ to: '/$project/$team/backlog', params: { project, team }, replace: true })
  },
})

const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/projects',
  staticData: { page: 'home' },
})

// A crafted address with '..' as the project or team goes to the start page
// instead, before App saves it as the team chosen last.
const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/$project/$team',
  beforeLoad: ({ params }) => {
    if (!isUsableName(params.project) || !isUsableName(params.team)) throw redirect({ to: '/', replace: true })
  },
})

const teamIndexRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: '/',
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/$project/$team/backlog', params, replace: true })
  },
})

const backlogRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'backlog',
  staticData: { page: 'backlog' },
})

// The sprint picked on the taskboard, as `?sprint=Sprint+12`, shared by its tabs (D114).
// Its name, or its id where the team has two sprints of that name (`sprintFromAddress`).
function taskboardSearch({ sprint }: Record<string, unknown>): { sprint?: string } {
  // The router reads a typed `?sprint=12` as a number. Returned even when undefined,
  // since the router keeps the raw value of a key left out here.
  return { sprint: typeof sprint === 'string' || typeof sprint === 'number' ? String(sprint) || undefined : undefined }
}

const taskboardRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard',
  validateSearch: taskboardSearch,
  staticData: { page: 'taskboard', view: 'board' },
})

const taskboardListRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard/list',
  validateSearch: taskboardSearch,
  staticData: { page: 'taskboard', view: 'list' },
})

const taskboardCapacityRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard/capacity',
  validateSearch: taskboardSearch,
  staticData: { page: 'taskboard', view: 'capacity' },
})

const taskboardBurndownRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard/burndown',
  validateSearch: taskboardSearch,
  staticData: { page: 'taskboard', view: 'burndown' },
})

const planRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'plan',
  staticData: { page: 'plan' },
})

const sprintsRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'sprints',
  staticData: { page: 'sprints' },
})

const settingsRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'settings',
  staticData: { page: 'settings' },
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  projectsRoute,
  teamRoute.addChildren([
    teamIndexRoute,
    backlogRoute,
    taskboardRoute,
    taskboardListRoute,
    taskboardCapacityRoute,
    taskboardBurndownRoute,
    planRoute,
    sprintsRoute,
    settingsRoute,
  ]),
])

// An unknown address goes to /, rendered by App's Outlet. Inside Azure DevOps the
// app lives in an iframe, so the address is kept in the hash instead (D84).
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    defaultNotFoundComponent: () => <Navigate to="/" replace />,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
  interface StaticDataRouteOption {
    page?: Page
    view?: TaskboardView
  }
}
