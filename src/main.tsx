import { Toast } from '@base-ui/react/toast'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createHashHistory, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TooltipProvider } from '@/components/ui/tooltip'
import './index.css'
import { Toaster } from './components/layout/Toaster.tsx'
import { AzureDevOpsError } from './lib/azure-devops.ts'
import { getSession, isExtensionBuild, startSession } from './lib/host.ts'
import { toasts } from './lib/toasts.ts'
import { createAppRouter } from './router.tsx'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: (failureCount, error) => {
        const permanent = error instanceof AzureDevOpsError && [401, 403, 404].includes(error.status)
        return !permanent && failureCount < 3
      },
    },
  },
})

const root = createRoot(document.getElementById('root')!)

async function start() {
  const startPath = await startSession()
  const { navigation } = getSession()

  // Inside Azure DevOps the page lives in the iframe's hash, starting from the
  // one in the Azure DevOps address, and is copied back to it on every change (D84).
  if (isExtensionBuild && startPath) window.history.replaceState(null, '', `#${startPath}`)
  const router = createAppRouter(isExtensionBuild ? createHashHistory() : undefined)
  if (navigation) router.subscribe('onResolved', () => navigation.replaceHash(router.state.location.href))

  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delay={300}>
          <Toast.Provider toastManager={toasts}>
            <RouterProvider router={router} />
            <Toaster />
          </Toast.Provider>
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}

start().catch((error: unknown) => {
  root.render(
    <main className="grid h-svh place-items-center p-6 text-center">
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-medium">SprintWorks could not start</h1>
        <p className="text-muted-foreground">
          {isExtensionBuild ? 'Open SprintWorks from Boards in Azure DevOps.' : 'Reload the page.'} ({error instanceof Error ? error.message : String(error)})
        </p>
      </div>
    </main>,
  )
})
