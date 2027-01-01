import { describe, expect, it, vi } from 'vitest'
import { AzureDevOpsError, type WorkItem } from '../../../lib/azure-devops.ts'
import { loadTaskboard, makeDoTasks, makeTask, type DoTaskClient, type NewTaskClient, type TaskboardClient } from '../../../pages/taskboard/taskboard-api.ts'
import type { BoardItem } from '../../../pages/taskboard/taskboard-logic.ts'

const workItem = (id: number, fields: Record<string, unknown>): WorkItem => ({ id, rev: 1, fields })

function fakeClient(): TaskboardClient {
  return {
    teamKey: ['Fabrikam', 'Data team'] as const,
    backlogConfiguration: vi.fn(async () => ({
      portfolioBacklogs: [],
      requirementBacklog: { name: 'Backlog items', rank: 1, workItemTypes: [{ name: 'Product Backlog Item' }] },
      taskBacklog: { name: 'Tasks', rank: 0, workItemTypes: [{ name: 'Task' }, { name: 'Bug' }], defaultWorkItemType: { name: 'Task' } },
      backlogFields: { typeFields: { Order: 'Microsoft.VSTS.Common.BacklogPriority', Effort: 'Microsoft.VSTS.Scheduling.Effort' } },
    })),
    taskboardColumns: vi.fn(async () => ({
      isCustomized: true,
      isValid: true,
      columns: [
        { id: 'review', name: 'Review', order: 2, mappings: [{ workItemType: 'Task', state: 'In Progress' }] },
        { id: 'todo', name: 'To Do', order: 0, mappings: [{ workItemType: 'Task', state: 'To Do' }] },
        { id: 'doing', name: 'In Progress', order: 1, mappings: [{ workItemType: 'Task', state: 'In Progress' }] },
      ],
    })),
    taskboardWorkItems: vi.fn(async () => ({ value: [{ workItemId: 11, state: 'In Progress', column: 'Review', columnId: 'review' }] })),
    iterationWorkItems: vi.fn(async () => ({
      workItemRelations: [
        { rel: null, source: null, target: { id: 1 } },
        { rel: 'System.LinkTypes.Hierarchy-Forward', source: { id: 1 }, target: { id: 11 } },
        { rel: 'System.LinkTypes.Hierarchy-Forward', source: { id: 1 }, target: { id: 12 } },
        { rel: null, source: null, target: { id: 2 } },
      ],
    })),
    typeFields: vi.fn(async (type: string) => ({
      value: [
        { referenceName: 'System.AreaPath', name: 'Area Path' },
        { referenceName: 'System.IterationPath', name: 'Iteration Path' },
        { referenceName: 'Microsoft.VSTS.Common.BacklogPriority', name: 'Backlog Priority' },
        ...(type === 'Product Backlog Item'
          ? [{ referenceName: 'Microsoft.VSTS.Scheduling.Effort', name: 'Effort' }]
          : [{ referenceName: 'Microsoft.VSTS.Scheduling.RemainingWork', name: 'Remaining Work' }]),
      ],
    })),
    workItemTypeStates: vi.fn(async (type: string) => ({
      value:
        type === 'Task'
          ? [
              { name: 'To Do', color: 'b2b2b2', category: 'Proposed' },
              { name: 'In Progress', color: '007acc', category: 'InProgress' },
              { name: 'Done', color: '339933', category: 'Completed' },
              { name: 'Removed', color: 'ffffff', category: 'Removed' },
            ]
          : [],
    })),
    workItems: vi.fn(async (ids: number[]) => ({
      value: ids.map((id) =>
        workItem(id, {
          'System.Title': `Item ${id}`,
          'System.WorkItemType': id < 10 ? 'Product Backlog Item' : 'Task',
          'System.State': id === 11 ? 'In Progress' : 'To Do',
          'System.AreaPath': 'Fabrikam',
          'System.IterationPath': 'Fabrikam\\Sprint 10',
          'Microsoft.VSTS.Common.BacklogPriority': id === 2 ? 1 : 2,
          ...(id < 10 ? { 'Microsoft.VSTS.Scheduling.Effort': 5 } : { 'System.Parent': 1, 'Microsoft.VSTS.Scheduling.RemainingWork': 2 }),
          ...(id === 1 ? { 'System.AssignedTo': { displayName: 'Visser, Lotte', uniqueName: 'lotte@example.com', imageUrl: 'x', id: 'secret' } } : {}),
        }),
      ),
    })),
  }
}

describe('loadTaskboard', () => {
  it('builds the board from the four reads', async () => {
    const client = fakeClient()
    const board = await loadTaskboard(client, 'sprint-10')

    expect(board.columns.map((column) => column.id)).toEqual(['todo', 'doing', 'review'])
    expect(board.items.map((item) => item.id)).toEqual([2, 1])
    expect(board.items[1]).toMatchObject({ effort: 5, assignedTo: { displayName: 'Visser, Lotte', uniqueName: 'lotte@example.com', imageUrl: 'x' } })
    expect(board.tasks.map((task) => [task.id, task.column, task.parent, task.remaining])).toEqual([
      [11, 'review', 1, 2],
      [12, 'todo', 1, 2],
    ])
    expect(board.taskType).toBe('Task')
    expect(board.effortField).toBe('Microsoft.VSTS.Scheduling.Effort')
    expect(client.taskboardWorkItems).toHaveBeenCalledWith('sprint-10')
    expect(client.workItemTypeStates).not.toHaveBeenCalled()
    expect(board.customized).toBe(true)
  })

  it('places tasks by state alone on a taskboard that was never customized, without asking for positions', async () => {
    const client = fakeClient()
    vi.mocked(client.taskboardColumns).mockResolvedValue({
      isCustomized: false,
      isValid: true,
      columns: [
        { id: 'todo', name: 'To Do', order: 0, mappings: [{ workItemType: 'Task', state: 'To Do' }] },
        { id: 'doing', name: 'In Progress', order: 1, mappings: [{ workItemType: 'Task', state: 'In Progress' }] },
      ],
    })

    const board = await loadTaskboard(client, 'sprint-10')

    expect(client.taskboardWorkItems).not.toHaveBeenCalled()
    expect(board.customized).toBe(false)
    expect(board.tasks.map((task) => [task.id, task.column])).toEqual([
      [11, 'doing'],
      [12, 'todo'],
    ])
  })

  it.each([false, true])('makes the columns from the task states when Azure DevOps sends none (isCustomized: %s)', async (isCustomized) => {
    const client = fakeClient()
    vi.mocked(client.taskboardColumns).mockResolvedValue({ isCustomized, isValid: true, columns: [] })

    const board = await loadTaskboard(client, 'sprint-10')

    expect(board.columns.map((column) => column.name)).toEqual(['To Do', 'In Progress', 'Done'])
    expect(board.tasks.map((task) => [task.id, task.column])).toEqual([
      [11, 'In Progress'],
      [12, 'To Do'],
    ])
    expect(board.customized).toBe(false)
    expect(client.taskboardWorkItems).not.toHaveBeenCalled()
  })

  it('only asks for fields the types have', async () => {
    const client = fakeClient()
    await loadTaskboard(client, 'sprint-10')
    const fields = vi.mocked(client.workItems).mock.calls[0][1]
    expect(fields).toContain('Microsoft.VSTS.Scheduling.Effort')
    expect(fields).toContain('Microsoft.VSTS.Scheduling.RemainingWork')
    expect(fields).toContain('System.AreaPath')
  })
})

describe('makeDoTasks', () => {
  const items: BoardItem[] = [1, 2, 3].map((id) => ({ id, title: `Item ${id}`, type: 'Product Backlog Item', state: 'New', areaPath: 'Fabrikam', iterationPath: 'Fabrikam\\Sprint 10' }))

  it('makes one task per item, once each, and goes on after a failure', async () => {
    const createWorkItem = vi.fn(async (_type: string, operations: unknown[]) => {
      const parent = JSON.stringify(operations).includes('/workItems/2')
      if (parent) throw new AzureDevOpsError(400, 'Bad request', 'TF401320: Rule error')
      return workItem(100 + createWorkItem.mock.calls.length, {})
    })
    const client: DoTaskClient = { createWorkItem, workItemUrl: (id) => `https://dev.azure.com/org/_apis/wit/workItems/${id}` }

    const result = await makeDoTasks(client, items, 'Task')

    expect(createWorkItem).toHaveBeenCalledTimes(3)
    expect(createWorkItem.mock.calls.every(([type]) => type === 'Task')).toBe(true)
    expect(result.made).toHaveLength(2)
    expect(result.failures).toEqual([{ id: 2, reason: 'TF401320: Rule error' }])
  })
})

describe('makeTask', () => {
  const item: BoardItem = { id: 7, title: 'Item 7', type: 'Product Backlog Item', state: 'New', areaPath: 'Fabrikam', iterationPath: 'Fabrikam\\Sprint 10' }

  const fakeClient = () => ({
    createWorkItem: vi.fn(async () => workItem(50, {})),
    workItemUrl: (id: number) => `https://dev.azure.com/org/_apis/wit/workItems/${id}`,
    reorder: vi.fn(async () => undefined),
  })

  it('makes one task of the board’s type under the item, then puts it above its first task', async () => {
    const client = fakeClient()

    const result = await makeTask(client as unknown as NewTaskClient, { item, title: 'Write tests' }, 'Task', 30)

    expect(client.createWorkItem).toHaveBeenCalledWith(
      'Task',
      expect.arrayContaining([
        { op: 'add', path: '/fields/System.Title', value: 'Write tests' },
        { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/org/_apis/wit/workItems/7' } },
      ]),
    )
    expect(client.reorder).toHaveBeenCalledWith({ ids: [50], parentId: 7, previousId: 0, nextId: 30 })
    expect(result.placementFailure).toBeUndefined()
  })

  it('sends no reorder when the item has no tasks yet', async () => {
    const client = fakeClient()
    await makeTask(client as unknown as NewTaskClient, { item, title: 'Write tests' }, 'Task', undefined)
    expect(client.reorder).not.toHaveBeenCalled()
  })

  it('never retries a failed create', async () => {
    const client = fakeClient()
    client.createWorkItem.mockRejectedValue(new AzureDevOpsError(400, 'Bad request', 'TF401320: Rule error'))

    await expect(makeTask(client as unknown as NewTaskClient, { item, title: 'Write tests' }, 'Task', 30)).rejects.toThrow()

    expect(client.createWorkItem).toHaveBeenCalledTimes(1)
    expect(client.reorder).not.toHaveBeenCalled()
  })

  it('keeps the task when only the reorder fails', async () => {
    const client = fakeClient()
    client.reorder.mockRejectedValue(new AzureDevOpsError(500, 'Server error', 'Reorder failed'))

    const result = await makeTask(client as unknown as NewTaskClient, { item, title: 'Write tests' }, 'Task', 30)

    expect(result.workItem.id).toBe(50)
    expect(result.placementFailure).toBe('Reorder failed')
  })
})
