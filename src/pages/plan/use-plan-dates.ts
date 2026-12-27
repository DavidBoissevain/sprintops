import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import type { Backlog } from '../backlog/backlog-api.ts'
import { startDateField, targetDateField } from '../backlog/backlog-api.ts'
import type { BacklogNode } from '../backlog/backlog-tree.ts'
import { applyEdit, iterationField } from '../backlog/edit/item-edits.ts'
import { datesPatch, iterationOffPlan, removePatch, type SprintSpans } from './plan-dates.ts'
import { isoOf } from '../../lib/sprint-dates.ts'
import type { Span } from './plan-layout.ts'

const mutationKey = ['plan-dates']

const isConflict = (error: unknown) =>
  error instanceof AzureDevOpsError && (error.status === 412 || /VS403351/.test(`${error.detail ?? ''} ${error.message}`))

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// `span` places the item; without it the dates and sprint that keep it on the plan
// are cleared, and it goes back to the tray.
export interface DatesRequest {
  node: BacklogNode
  span: Span | undefined
}

// One PATCH per drop, never retried (D35). The bar moves at once through the
// backlog cache, which the backlog page shares; a failure shows a toast, and the
// reload shows what Azure DevOps has.
export function usePlanDates(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>, sprints: SprintSpans) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]

  return useMutation({
    mutationKey,
    mutationFn: async ({ node, span }: DatesRequest) => {
      const operations = span ? datesPatch(node, span) : removePatch(node, sprints)
      if (operations.length > 0) await client.updateWorkItem(node.id, operations)
    },
    onMutate: async ({ node, span }) => {
      await queryClient.cancelQueries({ queryKey: backlogKey })
      queryClient.setQueryData<Backlog>(backlogKey, (backlog) => {
        if (!backlog) return backlog
        const iteration = span ? undefined : iterationOffPlan(node, sprints)
        const edits = [
          { field: startDateField, value: span && isoOf(span.from) },
          { field: targetDateField, value: span && isoOf(span.to - 1) },
          ...(iteration === undefined ? [] : [{ field: iterationField, value: iteration }]),
        ]
        return { ...backlog, tree: edits.reduce((tree, edit) => applyEdit(tree, node.id, edit), backlog.tree) }
      })
    },
    onError: (error, { node, span }) => {
      const reason = isConflict(error) ? 'Someone changed its dates or sprint in Azure DevOps in the meantime.' : reasonOf(error)
      toasts.add({
        title: span ? `Could not plan "${node.title}"` : `Could not remove "${node.title}" from the plan`,
        description: `${reason} Reloading to show what was saved.`,
      })
    },
    onSettled: (_result, _error, { node }) => {
      const item = queryClient.invalidateQueries({ queryKey: ['work-item', node.id] })
      if (queryClient.isMutating({ mutationKey }) > 1) return item
      return Promise.all([item, queryClient.invalidateQueries({ queryKey: ['backlog'] })])
    },
  })
}
