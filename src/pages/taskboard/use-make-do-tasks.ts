import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toasts } from '../../lib/toasts.ts'
import { reasonOf } from '../backlog/backlog-api.ts'
import { makeDoTasks, taskboardKey, type DoTaskClient } from './taskboard-api.ts'
import type { BoardItem } from './taskboard-logic.ts'

const plural = (count: number) => (count === 1 ? '1 "do" task' : `${count} "do" tasks`)

// Makes the "do" tasks picked in the dialog, then reloads the team's boards.
// Never retried (D35).
export function useMakeDoTasks(client: DoTaskClient & Pick<AzureDevOpsClient, 'teamKey'>, taskType: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: ['make-do-tasks'],
    mutationFn: (items: BoardItem[]) => makeDoTasks(client, items, taskType ?? 'Task'),
    onSuccess: ({ made, failures }) => {
      if (!failures.length) {
        toasts.add({ title: `Made ${plural(made.length)}` })
        return
      }
      const shown = failures.slice(0, 3).map(({ id, reason }) => `${id}: ${reason}`)
      if (failures.length > 3) shown.push(`and ${failures.length - 3} more`)
      toasts.add({
        title: made.length ? `Made ${plural(made.length)}, ${failures.length} failed` : `Could not make the "do" tasks`,
        description: shown.join('\n'),
      })
    },
    onError: (error) => toasts.add({ title: 'Could not make the "do" tasks', description: reasonOf(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskboardKey(client) }),
  })
}
