import { describe, expect, it, vi } from 'vitest'
import type { WorkItem } from '../../../lib/azure-devops.ts'
import { dayOf, type Sprint } from '../../../lib/sprint-dates.ts'
import { finishedKey, finishedQuery, loadFinished, type FinishedScope } from '../../../pages/plan/plan-api.ts'

const TARGET = 'Microsoft.VSTS.Scheduling.TargetDate'
const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const sprint = (name: string, start: string, end: string, exists = true): Sprint => ({
  key: start,
  name,
  start: d(start),
  end: d(end),
  iteration: exists ? { id: name, name, path: `Fabrikam\\${name}`, attributes: {} } : undefined,
})
const sprints = [
  sprint('Sprint 1', '2027-01-04', '2027-01-24'),
  sprint("Santa's run", '2027-01-25', '2027-02-14'),
  sprint('Sprint 3', '2027-02-15', '2027-03-07', false),
]
const scope: FinishedScope = {
  portfolioTypes: ['Epic', 'Feature'],
  areas: [
    { value: 'Fabrikam\\Web', includeChildren: true },
    { value: 'Fabrikam\\App', includeChildren: false },
  ],
  fields: ['System.Title', TARGET],
  extraFields: [TARGET],
  orderField: 'Order',
}

describe('finishedQuery', () => {
  it('asks for finished items of the team in the sprints that exist, or with a target date from a day before the first', () => {
    expect(finishedQuery(scope, sprints)).toBe(
      "SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] IN ('Epic', 'Feature') AND [System.State] IN ('Done', 'Closed')" +
        " AND ([System.AreaPath] UNDER 'Fabrikam\\Web' OR [System.AreaPath] = 'Fabrikam\\App')" +
        ` AND ([System.IterationPath] IN ('Fabrikam\\Sprint 1', 'Fabrikam\\Santa''s run') OR [${TARGET}] >= '2027-01-03')`,
    )
  })

  it('leaves the target date out when the process has none', () => {
    expect(finishedQuery({ ...scope, fields: ['System.Title'] }, sprints)).not.toContain(TARGET)
  })

  it('has nothing to ask without sprints or portfolio types', () => {
    expect(finishedQuery(scope, [])).toBeUndefined()
    expect(finishedQuery({ ...scope, portfolioTypes: [] }, sprints)).toBeUndefined()
  })
})

describe('loadFinished', () => {
  const clientWith = (count: number) => ({
    queryIds: vi.fn(async () => ({ workItems: Array.from({ length: count }, (_, index) => ({ id: index + 1 })) })),
    workItems: vi.fn(async (ids: number[]) => ({
      value: ids.map(
        (id): WorkItem => ({
          id,
          rev: 1,
          fields: { 'System.Title': `Feature ${id}`, 'System.WorkItemType': 'Feature', 'System.State': 'Done', [TARGET]: '2027-01-24T00:00:00Z' },
        }),
      ),
    })),
  })

  it('reads the items in batches of 200', async () => {
    const client = clientWith(201)
    const items = await loadFinished(client, scope, sprints)
    expect(client.workItems.mock.calls.map(([ids]) => ids.length)).toEqual([200, 1])
    expect(items).toHaveLength(201)
    expect(items[0]).toMatchObject({ id: 1, title: 'Feature 1', state: 'Done', fields: { [TARGET]: '2027-01-24T00:00:00Z' }, children: [] })
  })

  it('reads no items when none are found', async () => {
    const client = clientWith(0)
    expect(await loadFinished(client, scope, sprints)).toEqual([])
    expect(client.workItems).not.toHaveBeenCalled()
  })
})

describe('finishedKey', () => {
  it("starts with the backlog's key and changes with the first sprint shown", () => {
    const client = { teamKey: ['Fabrikam', 'Web'] as [string, string] }
    expect(finishedKey(client, sprints)).toEqual(['backlog', 'Fabrikam', 'Web', 'finished', '2027-01-04'])
    expect(finishedKey(client, sprints.slice(1))).not.toEqual(finishedKey(client, sprints))
  })
})
