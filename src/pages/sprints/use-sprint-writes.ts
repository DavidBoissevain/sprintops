import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AzureDevOpsError, retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { formatRange } from '../../lib/sprint-dates.ts'
import { createSprints, sprintNode, type SprintDraft } from '../../lib/sprint-nodes.ts'
import { toasts } from '../../lib/toasts.ts'
import { sprintsKey } from './sprints-api.ts'
import type { SprintRow } from './sprints-logic.ts'

export type SprintWritesClient = Pick<
  AzureDevOpsClient,
  'iterationNode' | 'createIteration' | 'addTeamIteration' | 'updateIteration' | 'deleteIteration' | 'teamKey'
>

export const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// Where a deleted sprint's items go: another sprint, or none (the project's root).
export type DeleteTarget = SprintRow | 'none'

// The project-level writes of the Sprints page (D76, D77). None is retried.
// Afterwards the page and the team's sprints reload; a rename or delete also changes
// items' Iteration Path, so the backlogs reload too. `onAssign` opens Team sprints
// on a sprint, from the toast after creating.
export function useSprintWrites(client: SprintWritesClient, onAssign: (id: string) => void) {
  const queryClient = useQueryClient()
  const reload = (items = false) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: sprintsKey(client) }),
      queryClient.invalidateQueries({ queryKey: ['iterations', ...client.teamKey] }),
      items && queryClient.invalidateQueries({ queryKey: ['backlog'] }),
    ])

  // New sprints are made in the project only, next to its last sprint in the tree
  // (`parentPath`); teams are ticked afterwards.
  const create = useMutation({
    mutationFn: ({ parentPath, drafts }: { parentPath: string; drafts: SprintDraft[] }) =>
      createSprints(client, parentPath, drafts, { addToTeam: false }),
    onSuccess: ({ done, failed }) => {
      const made = done.filter(({ existed }) => !existed)
      const title = `Created ${made.length} sprint${made.length === 1 ? '' : 's'}`
      const id = `sprints-created-${crypto.randomUUID()}`
      const assign = made[0] && {
        children: 'Assign to teams',
        onClick: () => {
          toasts.close(id)
          onAssign(made[0].node.identifier)
        },
      }
      if (failed) {
        toasts.add({
          id,
          title: `Could not create "${failed.draft.name}"`,
          description: `${reasonOf(failed.error)}${made.length ? ` ${title} before it.` : ''} Nothing after it was tried.`,
          actionProps: assign,
        })
      } else {
        toasts.add({ id, title: `${title}.`, timeout: 8000, actionProps: assign })
      }
    },
    onError: (error) => toasts.add({ title: 'Could not create the sprints', description: reasonOf(error) }),
    onSettled: () => reload(),
  })

  const update = useMutation({
    mutationFn: ({ row, draft }: { row: SprintRow; draft: SprintDraft }) => client.updateIteration(row.path, sprintNode(draft)),
    onSuccess: (_node, { draft }) => toasts.add({ title: `Saved "${draft.name}"`, description: formatRange(draft.start, draft.end), timeout: 4000 }),
    onError: (error, { row }) => toasts.add({ title: `Could not save "${row.name}"`, description: reasonOf(error) }),
    onSettled: () => reload(true),
  })

  const destroy = useMutation({
    mutationFn: async ({ row, target }: { row: SprintRow; target: DeleteTarget }) => {
      // The node's number, which the delete needs; the root for "No sprint".
      const { id } = await retryOnReset(() => client.iterationNode(target === 'none' ? '' : target.path))
      await client.deleteIteration(row.path, id)
    },
    onSuccess: (_result, { row, target }) =>
      toasts.add({
        title: `Deleted "${row.name}"`,
        description: target === 'none' ? 'Its items are in no sprint now.' : `Its items moved to "${target.name}".`,
        timeout: 5000,
      }),
    onError: (error, { row }) => toasts.add({ title: `Could not delete "${row.name}"`, description: reasonOf(error) }),
    onSettled: () => reload(true),
  })

  const pending = create.isPending || update.isPending || destroy.isPending
  return { create, update, destroy, pending }
}
