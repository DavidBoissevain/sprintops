import type { AzureDevOpsClient, Iteration, WorkItem } from '../../../lib/azure-devops.ts'
import { formatSprintDates } from '../../../lib/presentation.ts'
import { toAttachments } from './attachments.ts'

export type ItemClient = Pick<
  AzureDevOpsClient,
  | 'workItem'
  | 'comments'
  | 'addComment'
  | 'updateComment'
  | 'deleteComment'
  | 'iterations'
  | 'workItemTypeStates'
  | 'updateWorkItem'
  | 'attachment'
  | 'uploadAttachment'
  | 'connectionData'
  | 'picture'
  | 'teamKey'
>

// An identity as Azure DevOps returns it. `uniqueName` is what a write sends,
// since display names can repeat. `imageUrl` is their photo, which needs the PAT.
// `id` is what a mention names them by.
export interface Person {
  id?: string
  displayName: string
  uniqueName: string
  imageUrl?: string
}

export function toItemDetails({ fields, relations }: WorkItem, effortField: string) {
  const assignee = fields['System.AssignedTo'] as Person | undefined
  return {
    title: fields['System.Title'] as string,
    type: fields['System.WorkItemType'] as string,
    state: fields['System.State'] as string,
    assignedTo: assignee?.displayName,
    assignee,
    description: fields['System.Description'] as string | undefined,
    effort: fields[effortField] as number | undefined,
    iterationPath: fields['System.IterationPath'] as string,
    attachments: toAttachments(relations),
  }
}

// The root path has no separator and means the item isn't in a sprint. A sprint
// outside the team's list still has a name, but its dates aren't known.
export function iterationLabel(path: string, iterations: Iteration[] = []) {
  if (!path.includes('\\')) return undefined

  const { startDate, finishDate } = iterations.find((iteration) => iteration.path === path)?.attributes ?? {}
  return {
    name: path.split('\\').at(-1),
    dates: startDate && finishDate ? formatSprintDates(startDate, finishDate) : undefined,
  }
}
