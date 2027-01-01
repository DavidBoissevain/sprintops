import { describe, expect, it, vi } from 'vitest'
import { AzureDevOpsError, type BacklogConfiguration, type WorkItem } from '../../../lib/azure-devops.ts'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import {
  backlogFieldNames,
  backlogQuery,
  backlogTypes,
  childTypes,
  createDefaults,
  createItem,
  settingsPath,
  createOperations,
  deleteItems,
  descendantsQuery,
  fieldsToRequest,
  lastSiblingId,
  moveItem,
  MoveConflictError,
  restoreItems,
  stateCategories,
  toItem,
  topType,
  type CreateClient,
  type MoveClient,
  type RestoreClient,
} from '../../../pages/backlog/backlog-api.ts'

describe('backlogTypes', () => {
  it('lists types from the highest rank down', () => {
    const configuration: BacklogConfiguration = {
      portfolioBacklogs: [
        { name: 'Features', rank: 3, workItemTypes: [{ name: 'Feature' }] },
        { name: 'Epics', rank: 4, workItemTypes: [{ name: 'Epic' }] },
      ],
      requirementBacklog: { name: 'Backlog items', rank: 2, workItemTypes: [{ name: 'Product Backlog Item' }] },
      backlogFields: { typeFields: { Order: 'Microsoft.VSTS.Common.BacklogPriority', Effort: 'Microsoft.VSTS.Scheduling.Effort' } },
    }

    expect(backlogTypes(configuration)).toEqual(['Epic', 'Feature', 'Product Backlog Item'])
  })
})

describe('stateCategories', () => {
  const configuration: BacklogConfiguration = {
    portfolioBacklogs: [],
    requirementBacklog: { name: 'Stories', rank: 2, workItemTypes: [{ name: 'User Story' }] },
    backlogFields: { typeFields: { Order: 'Microsoft.VSTS.Common.StackRank', Effort: 'Microsoft.VSTS.Scheduling.StoryPoints' } },
  }

  it('joins the states of every type', () => {
    const workItemTypeMappedStates: BacklogConfiguration['workItemTypeMappedStates'] = [
      { workItemTypeName: 'User Story', states: { New: 'Proposed', Active: 'InProgress', Closed: 'Completed' } },
      { workItemTypeName: 'Task', states: { New: 'Proposed', Testing: 'InProgress' } },
    ]

    expect(stateCategories({ ...configuration, workItemTypeMappedStates })).toEqual({
      New: 'Proposed',
      Active: 'InProgress',
      Testing: 'InProgress',
      Closed: 'Completed',
    })
  })

  it('is empty without mapped states', () => {
    expect(stateCategories(configuration)).toEqual({})
  })
})

describe('backlogQuery', () => {
  it('escapes quotes in area paths', () => {
    const query = backlogQuery(['Epic'], [{ value: "O'Brien", includeChildren: true }])

    expect(query).toContain("[Source].[System.AreaPath] UNDER 'O''Brien'")
  })

  it('matches an area exactly when children are excluded', () => {
    const query = backlogQuery(['Epic'], [{ value: 'Team', includeChildren: false }])

    expect(query).toContain("[Target].[System.AreaPath] = 'Team'")
  })
})

describe('backlog fields', () => {
  it('joins the fields of every backlog type', async () => {
    const client = {
      typeFields: vi.fn(async (type: string) => ({
        value:
          type === 'Epic'
            ? [{ referenceName: 'Microsoft.VSTS.Scheduling.TargetDate', name: 'Target Date' }]
            : [{ referenceName: 'System.Tags', name: 'Tags' }],
      })),
    }

    const names = await backlogFieldNames(client, ['Epic', 'Product Backlog Item'])

    expect([...names]).toEqual([
      ['Microsoft.VSTS.Scheduling.TargetDate', 'Target Date'],
      ['System.Tags', 'Tags'],
    ])
  })

  it('only requests fields the process has', () => {
    const names = new Map([['System.Tags', 'Tags']])

    const fields = fieldsToRequest(['System.Tags', 'Microsoft.VSTS.Common.BusinessValue'], names, 'Microsoft.VSTS.Common.BacklogPriority')

    expect(fields).toContain('System.Tags')
    expect(fields).toContain('Microsoft.VSTS.Common.BacklogPriority')
    expect(fields).not.toContain('Microsoft.VSTS.Common.BusinessValue')
  })

  it('keeps the column fields that came back', () => {
    const workItem = {
      id: 7,
      rev: 1,
      fields: { 'System.Title': 'A', 'System.WorkItemType': 'Epic', 'System.State': 'New', 'System.Tags': 'ui', Other: 1 },
    }

    const item = toItem(workItem, 'Order', ['System.Tags', 'System.AreaPath'])

    expect(item.fields).toEqual({ 'System.Tags': 'ui' })
  })
})

describe('moveItem', () => {
  const parentRelation = (id: number) => ({ rel: 'System.LinkTypes.Hierarchy-Reverse', url: `https://example.test/workItems/${id}` })
  const childRelation = { rel: 'System.LinkTypes.Hierarchy-Forward', url: 'https://example.test/workItems/7' }

  function fakeClient(relations?: WorkItem['relations']) {
    const calls: string[] = []
    const client = {
      workItem: vi.fn(async (id: number) => {
        calls.push('read')
        return { id, rev: 4, fields: {}, relations }
      }),
      workItemUrl: (id: number) => `https://example.test/workItems/${id}`,
      updateWorkItem: vi.fn(async (id: number) => {
        calls.push('link')
        return { id, rev: 4, fields: {} }
      }),
      reorder: vi.fn(async () => {
        calls.push('order')
        return { value: [] }
      }),
    } satisfies MoveClient
    return { client, calls }
  }

  it('makes one call when the parent stays the same', async () => {
    const { client, calls } = fakeClient()

    await moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 5, previousId: 2, nextId: 3 })

    expect(calls).toEqual(['order'])
    expect(client.reorder).toHaveBeenCalledWith({ ids: [1], parentId: 5, previousId: 2, nextId: 3 })
  })

  it('reorders Epics with parent 0', async () => {
    const { client } = fakeClient()

    await moveItem(client, { items: [{ id: 1 }], previousId: 2, nextId: 0 })

    expect(client.reorder).toHaveBeenCalledWith({ ids: [1], parentId: 0, previousId: 2, nextId: 0 })
  })

  it('moves several items with a link change for each new parent, then one reorder', async () => {
    const { client, calls } = fakeClient([parentRelation(5)])

    await moveItem(client, { items: [{ id: 1, fromParent: 6 }, { id: 2, fromParent: 5 }, { id: 3, fromParent: 5 }], toParent: 6, previousId: 4, nextId: 0 })

    expect(calls).toEqual(['read', 'link', 'read', 'link', 'order'])
    expect(client.updateWorkItem.mock.calls.map(([id]) => id)).toEqual([2, 3])
    expect(client.reorder).toHaveBeenCalledWith({ ids: [1, 2, 3], parentId: 6, previousId: 4, nextId: 0 })
  })

  it('swaps the parent link in one patch, then sets the order', async () => {
    const { client, calls } = fakeClient([childRelation, parentRelation(5)])

    await moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 2, nextId: 0 })

    expect(calls).toEqual(['read', 'link', 'order'])
    expect(client.updateWorkItem).toHaveBeenCalledWith(1, [
      { op: 'test', path: '/rev', value: 4 },
      { op: 'remove', path: '/relations/1' },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.test/workItems/6' } },
    ])
    expect(client.reorder).toHaveBeenCalledWith({ ids: [1], parentId: 6, previousId: 2, nextId: 0 })
  })

  it('removes no link from an item without a parent', async () => {
    const { client } = fakeClient([childRelation])

    await moveItem(client, { items: [{ id: 1 }], toParent: 6, previousId: 0, nextId: 0 })

    expect(client.updateWorkItem).toHaveBeenCalledWith(1, [
      { op: 'test', path: '/rev', value: 4 },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.test/workItems/6' } },
    ])
  })

  it('replaces the link to a closed parent', async () => {
    const { client } = fakeClient([parentRelation(99)])

    await moveItem(client, { items: [{ id: 1, fromParent: 99 }], toParent: 6, previousId: 0, nextId: 0 })

    expect(client.updateWorkItem).toHaveBeenCalledWith(1, expect.arrayContaining([{ op: 'remove', path: '/relations/0' }]))
  })

  it('writes nothing when someone else changed the parent', async () => {
    const { client, calls } = fakeClient([parentRelation(8)])

    await expect(moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 0, nextId: 0 })).rejects.toBeInstanceOf(MoveConflictError)

    expect(calls).toEqual(['read'])
  })

  it('repeats the read after a reset connection', async () => {
    const { client, calls } = fakeClient([parentRelation(5)])
    client.workItem.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 0, nextId: 0 })

    expect(client.workItem).toHaveBeenCalledTimes(2)
    expect(calls).toEqual(['read', 'link', 'order'])
  })

  it('does not repeat a read that Azure DevOps refused', async () => {
    const { client } = fakeClient([parentRelation(5)])
    client.workItem.mockRejectedValueOnce(new Error('rejected'))

    await expect(moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 0, nextId: 0 })).rejects.toThrow('rejected')

    expect(client.workItem).toHaveBeenCalledTimes(1)
  })

  it('never repeats a write after a reset connection', async () => {
    const { client } = fakeClient([parentRelation(5)])
    client.updateWorkItem.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 0, nextId: 0 })).rejects.toThrow(TypeError)

    expect(client.updateWorkItem).toHaveBeenCalledTimes(1)
    expect(client.reorder).not.toHaveBeenCalled()
  })

  it('does not set the order when the parent change fails', async () => {
    const { client } = fakeClient([parentRelation(5)])
    client.updateWorkItem.mockRejectedValueOnce(new Error('rejected'))

    await expect(moveItem(client, { items: [{ id: 1, fromParent: 5 }], toParent: 6, previousId: 0, nextId: 0 })).rejects.toThrow('rejected')

    expect(client.reorder).not.toHaveBeenCalled()
  })

  it('leaves the parent link alone on a move to the top level', async () => {
    const { client, calls } = fakeClient([parentRelation(5)])

    await moveItem(client, { items: [{ id: 1, fromParent: 5 }], previousId: 2, nextId: 0 })

    expect(calls).toEqual(['order'])
  })

  it('removes the parent link when an undo detaches the item', async () => {
    const { client, calls } = fakeClient([childRelation, parentRelation(5)])

    await moveItem(client, { items: [{ id: 1, fromParent: 5 }], previousId: 2, nextId: 0, detach: true })

    expect(calls).toEqual(['read', 'link', 'order'])
    expect(client.updateWorkItem).toHaveBeenCalledWith(1, [
      { op: 'test', path: '/rev', value: 4 },
      { op: 'remove', path: '/relations/1' },
    ])
  })
})

describe('descendantsQuery', () => {
  it('follows child links at any depth, whatever the state', () => {
    const query = descendantsQuery([1, 2])

    expect(query).toContain('[Source].[System.Id] IN (1, 2)')
    expect(query).toContain("'System.LinkTypes.Hierarchy-Forward'")
    expect(query).toContain('MODE (Recursive)')
    expect(query).not.toContain('System.State')
  })
})

describe('deleteItems', () => {
  it('sends batches of 200 and reports each failed item', async () => {
    const ids = Array.from({ length: 201 }, (_, index) => index + 1)
    const client = {
      deleteWorkItems: vi.fn(async (batch: number[]) => ({
        results: batch.map((id) => (id === 3 ? { id, code: 403, message: 'No permission' } : { id, code: 200 })),
      })),
    }

    const { deleted, failures } = await deleteItems(client, ids)

    expect(client.deleteWorkItems.mock.calls.map(([batch]) => batch.length)).toEqual([200, 1])
    expect(deleted).toHaveLength(200)
    expect(failures).toEqual([{ id: 3, reason: 'No permission' }])
  })

  it('counts every item of a refused call as failed, and never retries', async () => {
    const client = { deleteWorkItems: vi.fn().mockRejectedValue(new AzureDevOpsError(403, 'HTTP 403', 'Access denied')) }

    const { deleted, failures } = await deleteItems(client, [1, 2])

    expect(client.deleteWorkItems).toHaveBeenCalledTimes(1)
    expect(deleted).toEqual([])
    expect(failures).toEqual([
      { id: 1, reason: 'Access denied' },
      { id: 2, reason: 'Access denied' },
    ])
  })
})

describe('restoreItems', () => {
  const parentRelation = (id: number) => ({ rel: 'System.LinkTypes.Hierarchy-Reverse', url: `https://example.test/workItems/${id}` })

  function fakeClient(relations: Record<number, WorkItem['relations']>) {
    const client = {
      restoreWorkItem: vi.fn(async (id: number) => ({ id, code: 200 })),
      workItem: vi.fn(async (id: number) => ({ id, rev: 7, fields: {}, relations: relations[id] })),
      workItemUrl: (id: number) => `https://example.test/workItems/${id}`,
      updateWorkItem: vi.fn(async (id: number) => ({ id, rev: 8, fields: {} })),
    } satisfies RestoreClient
    return client
  }

  it('restores every item and leaves a parent link that came back', async () => {
    const client = fakeClient({ 11: [parentRelation(1)] })

    const failures = await restoreItems(client, [{ id: 11, parent: 1 }, { id: 2 }])

    expect(failures).toEqual([])
    expect(client.restoreWorkItem.mock.calls.map(([id]) => id)).toEqual([11, 2])
    expect(client.updateWorkItem).not.toHaveBeenCalled()
  })

  it('puts a missing parent link back', async () => {
    const client = fakeClient({})

    await restoreItems(client, [{ id: 11, parent: 1 }])

    expect(client.updateWorkItem).toHaveBeenCalledWith(11, [
      { op: 'test', path: '/rev', value: 7 },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.test/workItems/1' } },
    ])
  })

  it('does not link a child to a parent that could not be restored', async () => {
    const client = fakeClient({})
    client.restoreWorkItem.mockImplementation(async (id: number) => {
      if (id === 1) throw new AzureDevOpsError(404, 'HTTP 404', 'Not in the Recycle Bin')
      return { id, code: 200 }
    })

    const failures = await restoreItems(client, [{ id: 1 }, { id: 11, parent: 1 }])

    expect(failures).toEqual([{ id: 1, reason: 'Not in the Recycle Bin' }])
    expect(client.workItem).not.toHaveBeenCalled()
  })
})

describe('creating items', () => {
  const configuration: BacklogConfiguration = {
    portfolioBacklogs: [
      { name: 'Features', rank: 3, workItemTypes: [{ name: 'Feature' }], defaultWorkItemType: { name: 'Feature' } },
      { name: 'Epics', rank: 4, workItemTypes: [{ name: 'Epic' }], defaultWorkItemType: { name: 'Epic' } },
    ],
    requirementBacklog: {
      name: 'Backlog items',
      rank: 2,
      workItemTypes: [{ name: 'Product Backlog Item' }, { name: 'Bug' }],
      defaultWorkItemType: { name: 'Product Backlog Item' },
    },
    backlogFields: { typeFields: { Order: 'Microsoft.VSTS.Common.BacklogPriority', Effort: 'Microsoft.VSTS.Scheduling.Effort' } },
  }
  const defaults = { area: 'Project\\Team', iteration: 'Project\\Sprint 1' }

  it('gives each level the default type of the level below, and the lowest level none', () => {
    expect(childTypes(configuration)).toEqual({ Epic: 'Feature', Feature: 'Product Backlog Item' })
    expect(topType(configuration)).toBe('Epic')
  })

  it('falls back to the first type when a level has no default', () => {
    const { defaultWorkItemType: _, ...features } = configuration.portfolioBacklogs[0]
    expect(childTypes({ ...configuration, portfolioBacklogs: [features, configuration.portfolioBacklogs[1]] })).toMatchObject({ Epic: 'Feature' })
  })

  it("uses the team's default area and iteration, and the root's name for its empty path", () => {
    const team = { defaultValue: 'Project\\Team', values: [] }
    const root = { name: 'Project', path: '' }

    expect(createDefaults(team, { backlogIteration: root, defaultIteration: { name: 'Sprint 1', path: 'Project\\Sprint 1' } }, 'Project')).toEqual(defaults)
    expect(createDefaults(team, { backlogIteration: root, defaultIteration: null }, 'Project').iteration).toBe('Project')
  })

  it('puts the project in front of a default iteration that comes relative to the root, as @currentIteration gives it', () => {
    const team = { defaultValue: 'Project\\Team', values: [] }
    const root = { name: 'Project', path: '' }
    const current = { name: 'Sprint 1', path: '\\Sprint 1' }
    const nested = { name: 'Sprint 3', path: '\\Release 2\\Sprint 3' }

    expect(createDefaults(team, { backlogIteration: root, defaultIteration: current }, 'Project').iteration).toBe('Project\\Sprint 1')
    expect(createDefaults(team, { backlogIteration: root, defaultIteration: nested }, 'Project').iteration).toBe('Project\\Release 2\\Sprint 3')
  })

  it("names the backlog iteration after the root when its path is empty", () => {
    expect(settingsPath({ name: 'Project', path: '' }, 'Project')).toBe('Project')
    expect(settingsPath({ name: 'Release 2', path: 'Project\\Release 2' }, 'Project')).toBe('Project\\Release 2')
  })

  it('links a new child to its parent', () => {
    expect(createOperations({ type: 'Feature', title: 'New', parent: 5 }, defaults, 'https://example.test/workItems/5')).toEqual([
      { op: 'add', path: '/fields/System.Title', value: 'New' },
      { op: 'add', path: '/fields/System.AreaPath', value: 'Project\\Team' },
      { op: 'add', path: '/fields/System.IterationPath', value: 'Project\\Sprint 1' },
      { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.test/workItems/5' } },
    ])
    expect(createOperations({ type: 'Epic', title: 'New' }, defaults)).toHaveLength(3)
  })

  function fakeClient(reorder: CreateClient['reorder'] = vi.fn(async () => ({ value: [] }))) {
    return {
      createWorkItem: vi.fn(async () => ({ id: 42, rev: 1, fields: { 'System.Title': 'New' } })),
      workItemUrl: (id: number) => `https://example.test/workItems/${id}`,
      reorder: vi.fn(reorder),
    }
  }

  it('creates the item, then places it below the last sibling', async () => {
    const client = fakeClient()

    const { workItem, placementFailure } = await createItem(client, { type: 'Feature', title: 'New', parent: 5, lastSiblingId: 9 }, defaults)

    expect(workItem.id).toBe(42)
    expect(placementFailure).toBeUndefined()
    expect(client.createWorkItem).toHaveBeenCalledWith('Feature', expect.arrayContaining([expect.objectContaining({ path: '/relations/-' })]))
    expect(client.reorder).toHaveBeenCalledWith({ ids: [42], parentId: 5, previousId: 9, nextId: 0 })
  })

  it("puts the item in the given iteration instead of the team's default", async () => {
    const client = fakeClient()
    const iterationOp = (value: string) => expect.arrayContaining([{ op: 'add', path: '/fields/System.IterationPath', value }])

    await createItem(client, { type: 'Epic', title: 'New', iteration: 'Project' }, defaults)
    expect(client.createWorkItem).toHaveBeenLastCalledWith('Epic', iterationOp('Project'))

    await createItem(client, { type: 'Epic', title: 'New' }, defaults)
    expect(client.createWorkItem).toHaveBeenLastCalledWith('Epic', iterationOp('Project\\Sprint 1'))
  })

  it('places a top-level item with parent 0', async () => {
    const client = fakeClient()

    await createItem(client, { type: 'Epic', title: 'New' }, defaults)

    expect(client.reorder).toHaveBeenCalledWith({ ids: [42], parentId: 0, previousId: 0, nextId: 0 })
  })

  it('keeps a created item when placing it fails', async () => {
    const client = fakeClient(async () => {
      throw new AzureDevOpsError(400, 'HTTP 400', 'Bad order')
    })

    const result = await createItem(client, { type: 'Epic', title: 'New' }, defaults)

    expect(result).toMatchObject({ workItem: { id: 42 }, placementFailure: 'Bad order' })
  })

  it('does not reorder when the create fails', async () => {
    const client = fakeClient()
    client.createWorkItem.mockRejectedValue(new AzureDevOpsError(400, 'HTTP 400'))

    await expect(createItem(client, { type: 'Epic', title: 'New' }, defaults)).rejects.toThrow('HTTP 400')
    expect(client.reorder).not.toHaveBeenCalled()
  })

  it("finds the parent's last child, or the last top-level item of the same type", () => {
    const node = (id: number, type: string, children: BacklogNode[] = []): BacklogNode => ({ id, type, title: '', state: 'New', fields: {}, children })
    const epic = node(1, 'Epic', [node(2, 'Feature'), node(3, 'Feature')])
    const tree = [epic, node(4, 'Epic'), node(5, 'Feature')]

    expect(lastSiblingId(tree, epic, 'Feature')).toBe(3)
    expect(lastSiblingId(tree, undefined, 'Epic')).toBe(4)
    expect(lastSiblingId(tree, node(6, 'Epic'), 'Feature')).toBeUndefined()
  })
})
