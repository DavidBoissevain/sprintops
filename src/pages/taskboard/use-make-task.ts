import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { makeTask, taskboardKey, type DoTaskClient } from './taskboard-api.ts'
import type { BoardItem } from './taskboard-logic.ts'

// Makes a task typed on the board, then reloads the team's boards. The reload is
// returned, so the draft card stays until the real one is there. Never retried (D35).
export function useMakeTask(client: DoTaskClient & Pick<AzureDevOpsClient, 'teamKey'>, taskType: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: ['make-task'],
    mutationFn: ({ item, title }: { item: BoardItem; title: string }) => makeTask(client, item, title, taskType ?? 'Task'),
    onError: (error) => toasts.add({ title: 'Could not create the task', description: reasonOf(error) }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: taskboardKey(client) }),
        // Every team's backlog, since the task can show in another team too.
        queryClient.invalidateQueries({ queryKey: ['backlog'] }),
      ]),
  })
}
