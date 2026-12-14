import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { createItem, toItem, type CreateClient, type CreateDefaults, type NewItem } from '../backlog-api.ts'

// Makes an item from the backlog (D63) and returns it as a backlog item for the
// dialog. Its details go into the dialog's cache, so the dialog fills at once,
// and the backlog reloads to show the new row. Never retried (D35).
export function useCreateItem(client: CreateClient, defaults: CreateDefaults | undefined, orderField: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: ['create-item'],
    mutationFn: async (item: NewItem) => {
      if (!defaults || !orderField) throw new Error('The backlog has not loaded yet.')
      const result = await createItem(client, item, defaults)
      return { ...result, item: toItem(result.workItem, orderField) }
    },
    onSuccess: ({ workItem, placementFailure }) => {
      queryClient.setQueryData(['work-item', workItem.id], workItem)
      if (placementFailure) {
        toasts.add({ title: 'Created, but not at the bottom', description: `${placementFailure} It shows where Azure DevOps put it.` })
      }
    },
    onError: (error) => {
      toasts.add({ title: 'Could not create the item', description: error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error.message })
    },
    // Every team's backlog, since the item can show in another team too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['backlog'] }),
  })
}
