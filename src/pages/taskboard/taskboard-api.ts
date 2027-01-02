import { retryOnReset, type AzureDevOpsClient, type WorkItem } from '../../lib/azure-devops.ts'
import { backlogFieldNames, fieldsToRequest, reasonOf, stateCategories, type ItemFailure } from '../backlog/backlog-api.ts'
import { availableColumns } from '../backlog/table/backlog-columns.ts'
import { listCatalogue } from './list/sprint-list.ts'
import {
  byOrder,
  columnOf,
  columnsFromStates,
  doTaskOperations,
  newTaskOperations,
  remainingWorkField,
  type Board,
  type BoardItem,
  type NewTask,
  type Person,
} from './taskboard-logic.ts'

const batchSize = 200

export type TaskboardClient = Pick<
  AzureDevOpsClient,
  'teamKey' | 'backlogConfiguration' | 'taskboardColumns' | 'taskboardWorkItems' | 'iterationWorkItems' | 'typeFields' | 'workItemTypeStates' | 'workItems'
>

// Every sprint's board of the team; the sprint's id comes last.
export const taskboardKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, iterationId?: string) =>
  iterationId ? ['taskboard', ...client.teamKey, iterationId] : ['taskboard', ...client.teamKey]

const numberOf = (value: unknown) => (typeof value === 'number' ? value : undefined)

function toBoardItem(workItem: WorkItem, orderField: string, effortField: string, listFields: string[]): BoardItem {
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
    fields: Object.fromEntries(listFields.flatMap((field) => (field in fields ? [[field, fields[field]]] : []))),
  }
}

// A sprint's taskboard: the team's columns, the backlog items and tasks in the sprint,
// and each task's column as Azure DevOps keeps it. The list draws from the same data,
// so its column fields come along.
export async function loadTaskboard(client: TaskboardClient, iterationId: string): Promise<Board> {
  const [configuration, { columns: sent, customized, positions }, { workItemRelations }] = await Promise.all([
    retryOnReset(() => client.backlogConfiguration()),
    loadColumns(client, iterationId),
    retryOnReset(() => client.iterationWorkItems(iterationId)),
  ])
  const itemTypes = configuration.requirementBacklog.workItemTypes.map((type) => type.name)
  const taskTypes = configuration.taskBacklog?.workItemTypes.map((type) => type.name) ?? ['Task']
  const taskType = configuration.taskBacklog?.defaultWorkItemType?.name ?? taskTypes[0] ?? 'Task'
  const orderField = configuration.backlogFields.typeFields.Order
  const effortField = configuration.backlogFields.typeFields.Effort

  const [fieldNames, columns] = await Promise.all([
    backlogFieldNames(client, [...itemTypes, ...taskTypes]),
    sent.length > 0 ? sent : loadStateColumns(client, taskTypes),
  ])
  const listColumns = availableColumns(listCatalogue(effortField), fieldNames)
  const listFields = [...new Set(listColumns.map((column) => column.field))]
  const fields = fieldsToRequest(['System.AreaPath', 'System.IterationPath', effortField, remainingWorkField, ...listFields], fieldNames, orderField)
  const ids = [...new Set(workItemRelations.map(({ target }) => target.id))]
  const batches = []
  for (let start = 0; start < ids.length; start += batchSize) {
    batches.push(retryOnReset(() => client.workItems(ids.slice(start, start + batchSize), fields)))
  }
  const all = (await Promise.all(batches)).flatMap(({ value }) => value.map((workItem) => toBoardItem(workItem, orderField, effortField, listFields)))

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
    customized,
    itemTypes,
    taskTypes,
    listColumns,
    stateCategories: stateCategories(configuration),
  }
}

// The columns, and the column each task is in. A team that never customized its
// taskboard has one column per state, or gets none at all (D107). Azure DevOps then
// refuses the positions with TaskboardColumnNotCustomizedException (a new project,
// 2026-12-21), so the state alone places each task.
async function loadColumns(client: TaskboardClient, iterationId: string) {
  const { columns, isCustomized } = await retryOnReset(() => client.taskboardColumns())
  const customized = isCustomized !== false && columns.length > 0
  const positions = customized ? await retryOnReset(() => client.taskboardWorkItems(iterationId)) : { value: [] }
  return { columns, customized, positions }
}

async function loadStateColumns(client: TaskboardClient, taskTypes: string[]) {
  return columnsFromStates(
    await Promise.all(taskTypes.map(async (type) => ({ type, states: (await retryOnReset(() => client.workItemTypeStates(type))).value }))),
  )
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

export type NewTaskClient = Pick<AzureDevOpsClient, 'createWorkItem' | 'workItemUrl' | 'reorder'>

// One task under the item, typed on the board, then a reorder that puts it above
// the item's first task (`firstTaskId`), so it shows at the top. Neither is retried
// (D35). A failed reorder leaves the task made, so it comes back as
// `placementFailure` instead of an error.
export async function makeTask(client: NewTaskClient, task: NewTask, taskType: string, firstTaskId: number | undefined) {
  const workItem = await client.createWorkItem(taskType, newTaskOperations(task, client.workItemUrl(task.item.id)))
  if (firstTaskId === undefined) return { workItem }
  try {
    await client.reorder({ ids: [workItem.id], parentId: task.item.id, previousId: 0, nextId: firstTaskId })
    return { workItem }
  } catch (error) {
    return { workItem, placementFailure: reasonOf(error) }
  }
}
