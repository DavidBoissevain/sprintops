import { retryOnReset, type AzureDevOpsClient, type WorkItem } from '../../lib/azure-devops.ts'
import { backlogFieldNames, fieldsToRequest, reasonOf, type ItemFailure } from '../backlog/backlog-api.ts'
import { byOrder, columnOf, doTaskOperations, newTaskOperations, remainingWorkField, type Board, type BoardItem, type Person } from './taskboard-logic.ts'

const batchSize = 200

export type TaskboardClient = Pick<
  AzureDevOpsClient,
  'teamKey' | 'backlogConfiguration' | 'taskboardColumns' | 'taskboardWorkItems' | 'iterationWorkItems' | 'typeFields' | 'workItems'
>

// Every sprint's board of the team; the sprint's id comes last.
export const taskboardKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, iterationId?: string) =>
  iterationId ? ['taskboard', ...client.teamKey, iterationId] : ['taskboard', ...client.teamKey]

const numberOf = (value: unknown) => (typeof value === 'number' ? value : undefined)

function toBoardItem(workItem: WorkItem, orderField: string, effortField: string): BoardItem {
  const { fields } = workItem
  const assignedTo = fields['System.AssignedTo'] as Person | undefined
  return {
    id: workItem.id,
    title: fields['System.Title'] as string,
    type: fields['System.WorkItemType'] as string,
    state: fields['System.State'] as string,
    assignedTo: assignedTo && { displayName: assignedTo.displayName, uniqueName: assignedTo.uniqueName, imageUrl: assignedTo.imageUrl },
    areaPath: fields['System.AreaPath'] as string,
    iterationPath: fields['System.IterationPath'] as string,
    order: numberOf(fields[orderField]),
    parent: numberOf(fields['System.Parent']),
    effort: numberOf(fields[effortField]),
    remaining: numberOf(fields[remainingWorkField]),
  }
}

// A sprint's taskboard: the team's columns, the backlog items and tasks in the sprint,
// and each task's column as Azure DevOps keeps it.
export async function loadTaskboard(client: TaskboardClient, iterationId: string): Promise<Board> {
  const [configuration, { columns }, positions, { workItemRelations }] = await Promise.all([
    retryOnReset(() => client.backlogConfiguration()),
    retryOnReset(() => client.taskboardColumns()),
    retryOnReset(() => client.taskboardWorkItems(iterationId)),
    retryOnReset(() => client.iterationWorkItems(iterationId)),
  ])
  const itemTypes = configuration.requirementBacklog.workItemTypes.map((type) => type.name)
  const taskTypes = configuration.taskBacklog?.workItemTypes.map((type) => type.name) ?? ['Task']
  const taskType = configuration.taskBacklog?.defaultWorkItemType?.name ?? taskTypes[0] ?? 'Task'
  const orderField = configuration.backlogFields.typeFields.Order
  const effortField = configuration.backlogFields.typeFields.Effort

  const fieldNames = await backlogFieldNames(client, [...itemTypes, ...taskTypes])
  const fields = fieldsToRequest(['System.AreaPath', 'System.IterationPath', effortField, remainingWorkField], fieldNames, orderField)
  const ids = [...new Set(workItemRelations.map(({ target }) => target.id))]
  const batches = []
  for (let start = 0; start < ids.length; start += batchSize) {
    batches.push(retryOnReset(() => client.workItems(ids.slice(start, start + batchSize), fields)))
  }
  const all = (await Promise.all(batches)).flatMap(({ value }) => value.map((workItem) => toBoardItem(workItem, orderField, effortField)))

  const sorted = [...columns].sort((a, b) => a.order - b.order)
  const placed = new Map(positions.value.map(({ workItemId, columnId }) => [workItemId, columnId]))
  return {
    columns: sorted,
    items: all.filter((item) => itemTypes.includes(item.type)).sort(byOrder),
    tasks: all
      .filter((item) => taskTypes.includes(item.type))
      .sort(byOrder)
      .map((task) => ({ ...task, column: columnOf(task, sorted, placed) })),
    taskType,
    effortField,
  }
}

export type DoTaskClient = Pick<AzureDevOpsClient, 'createWorkItem' | 'workItemUrl'>

// One "do" task per item, one at a time. A create is never retried (D35); a failure
// doesn't stop the rest.
export async function makeDoTasks(client: DoTaskClient, items: BoardItem[], taskType: string) {
  const made: number[] = []
  const failures: ItemFailure[] = []
  for (const item of items) {
    try {
      const task = await client.createWorkItem(taskType, doTaskOperations(item, client.workItemUrl(item.id)))
      made.push(task.id)
    } catch (error) {
      failures.push({ id: item.id, reason: reasonOf(error) })
    }
  }
  return { made, failures }
}

// One task under the item, typed on the board. Never retried (D35).
export const makeTask = (client: DoTaskClient, item: BoardItem, title: string, taskType: string) =>
  client.createWorkItem(taskType, newTaskOperations(item, title, client.workItemUrl(item.id)))
