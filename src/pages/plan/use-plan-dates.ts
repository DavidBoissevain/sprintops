import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import type { Backlog } from '../backlog/backlog-api.ts'
import { applyEdit } from '../backlog/edit/item-edits.ts'
import { taskboardKey } from '../taskboard/taskboard-api.ts'
import { planPatch, type PlanChange } from './plan-dates.ts'

const mutationKey = ['plan-dates']

const isConflict = (error: unknown) =>
  error instanceof AzureDevOpsError && (error.status === 412 || /VS403351/.test(`${error.detail ?? ''} ${error.message}`))

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// `kind` is only for the words of a failure. An undo's changes put earlier ones back.
export interface DatesRequest {
  changes: PlanChange[]
  kind: 'plan' | 'remove' | 'undo'
}

const failureTitle = {
  plan: (title: string) => `Could not plan "${title}"`,
  remove: (title: string) => `Could not remove "${title}" from the plan`,
  undo: (title: string) => `Could not undo the change to "${title}"`,
}

// The dates and sprints one drop changes. Each item is its own PATCH, sent together
// and never retried (D35). The bars move at once through the backlog cache, which the
// backlog page shares; each failure shows a toast, and the reload shows what Azure
// DevOps has. Gives the changes that saved, so they can be undone (D98).
export function usePlanDates(client: Pick<AzureDevOpsClient, 'updateWorkItem' | 'teamKey'>) {
  const queryClient = useQueryClient()
  const backlogKey = ['backlog', ...client.teamKey]

  return useMutation({
    mutationKey,
    mutationFn: async ({ changes }: DatesRequest) => {
      const results = await Promise.allSettled(changes.map((change) => client.updateWorkItem(change.node.id, planPatch(change))))
      return {
        saved: changes.filter((_, index) => results[index].status === 'fulfilled'),
        failures: results.flatMap((result, index) => (result.status === 'rejected' ? [{ node: changes[index].node, error: result.reason as unknown }] : [])),
      }
    },
    onMutate: async ({ changes }) => {
      // Nothing reloads after this, so what is loading must go on.
      if (changes.length === 0) return
      await queryClient.cancelQueries({ queryKey: backlogKey })
      queryClient.setQueryData<Backlog>(
        backlogKey,
        (backlog) =>
          backlog && {
            ...backlog,
            tree: changes.reduce((tree, { node, edits }) => edits.reduce((next, edit) => applyEdit(next, node.id, edit), tree), backlog.tree),
          },
      )
    },
    onSuccess: ({ failures }, { kind }) => {
      if (kind === 'undo' && failures.length === 0) toasts.add({ title: 'Change undone', timeout: 3000 })
      for (const { node, error } of failures) {
        const reason = isConflict(error) ? 'Someone changed its dates or sprint in Azure DevOps in the meantime.' : reasonOf(error)
        toasts.add({ title: failureTitle[kind](node.title), description: `${reason} Reloading to show what was saved.` })
      }
    },
    onSettled: (_result, _error, { changes }) => {
      // Undoing a drop that only moved rows sends nothing.
      if (changes.length === 0) return
      const items = changes.map(({ node }) => queryClient.invalidateQueries({ queryKey: ['work-item', node.id] }))
      if (queryClient.isMutating({ mutationKey }) > 1) return Promise.all(items)
      // An undo can put a sprint back while a taskboard is open.
      return Promise.all([
        ...items,
        queryClient.invalidateQueries({ queryKey: ['backlog'] }),
        queryClient.invalidateQueries({ queryKey: taskboardKey(client) }),
      ])
    },
  })
}
