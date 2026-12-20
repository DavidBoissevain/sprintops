import { createRootRoute, createRoute, createRouter, Navigate, redirect } from '@tanstack/react-router'
import App from './App.tsx'
import { loadSelectedTeam } from './lib/teams.ts'

export type Page = 'home' | 'backlog' | 'taskboard' | 'plan' | 'sprints'
// The taskboard page's tabs: the board, the sprint's list, or its capacity.
export type TaskboardView = 'board' | 'list' | 'capacity'

// Every page has its own address, with the team in it (D80). App renders every
// page itself and reads the page from the matched route's staticData.
const rootRoute = createRootRoute({ component: App })

// The app starts on the backlog of the team chosen last (D64).
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    const { project, team } = loadSelectedTeam()
    throw redirect({ to: '/$project/$team/backlog', params: { project, team }, replace: true })
  },
})

const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/projects',
  staticData: { page: 'home' },
})

const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/$project/$team',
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

const taskboardRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard',
  staticData: { page: 'taskboard', view: 'board' },
})

const taskboardListRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard/list',
  staticData: { page: 'taskboard', view: 'list' },
})

const taskboardCapacityRoute = createRoute({
  getParentRoute: () => teamRoute,
  path: 'taskboard/capacity',
  staticData: { page: 'taskboard', view: 'capacity' },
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

const routeTree = rootRoute.addChildren([
  indexRoute,
  projectsRoute,
  teamRoute.addChildren([teamIndexRoute, backlogRoute, taskboardRoute, taskboardListRoute, taskboardCapacityRoute, planRoute, sprintsRoute]),
])

// An unknown address goes to /, rendered by App's Outlet.
export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <Navigate to="/" replace />,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
  interface StaticDataRouteOption {
    page?: Page
    view?: TaskboardView
  }
}
