import { describe, expect, it } from 'vitest'
import type { IterationNode, IterationNodeCreate } from '../../lib/azure-devops.ts'
import { dayOf } from '../../lib/sprint-dates.ts'
import { createSprints, existingNode, parentPathOf, sprintNode, type SprintNodesClient } from '../../lib/sprint-nodes.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const node = (name: string): IterationNode => ({ id: 1, identifier: `id-${name}`, name, path: `\\Project\\Iteration\\${name}` })

describe('parentPathOf', () => {
  it('is the root for a sprint directly under the project', () => {
    expect(parentPathOf('Project\\Sprint 10')).toBe('')
  })

  it('keeps the folders between the project and the sprint', () => {
    expect(parentPathOf('Project\\2027\\Q1\\Sprint 3')).toBe('2027\\Q1')
  })
})

describe('existingNode', () => {
  it('finds a sibling with the same name regardless of case', () => {
    expect(existingNode([node('Sprint 10'), node('sprint 11')], 'Sprint 11')?.identifier).toBe('id-sprint 11')
  })

  it('finds nothing when the name is new or there are no siblings', () => {
    expect(existingNode([node('Sprint 10')], 'Sprint 11')).toBeUndefined()
    expect(existingNode(undefined, 'Sprint 11')).toBeUndefined()
  })
})

describe('sprintNode', () => {
  it('sends the name and the first and last day at midnight UTC', () => {
    expect(sprintNode({ name: 'Sprint 21', start: d('2027-01-13'), end: d('2027-02-09') })).toEqual({
      name: 'Sprint 21',
      attributes: { startDate: '2027-01-13T00:00:00Z', finishDate: '2027-02-09T00:00:00Z' },
    })
  })
})

describe('createSprints', () => {
  function fakeClient(siblings: IterationNode[], failOn?: string) {
    const calls: string[] = []
    const client: SprintNodesClient = {
      iterationNode: async () => ({ ...node('Iteration'), children: siblings }),
      createIteration: async (_parent: string, created: IterationNodeCreate) => {
        calls.push(`create ${created.name}`)
        if (created.name === failOn) throw new Error('refused')
        return node(created.name)
      },
      addTeamIteration: async (id: string) => {
        calls.push(`add ${id}`)
        return { id, name: id, path: id, attributes: {} }
      },
    }
    return { client, calls }
  }
  const draft = (name: string) => ({ name, start: d('2027-01-04'), end: d('2027-01-17') })

  it('creates new sprints and adds an existing one as it is, in order', async () => {
    const { client, calls } = fakeClient([node('sprint 12')])
    const result = await createSprints(client, '', [draft('Sprint 11'), draft('Sprint 12')], { addToTeam: true })
    expect(calls).toEqual(['create Sprint 11', 'add id-Sprint 11', 'add id-sprint 12'])
    expect(result.done.map(({ existed }) => existed)).toEqual([false, true])
    expect(result.failed).toBeUndefined()
  })

  it('only creates the new ones when the team is left out', async () => {
    const { client, calls } = fakeClient([node('sprint 12')])
    const result = await createSprints(client, '', [draft('Sprint 11'), draft('Sprint 12')], { addToTeam: false })
    expect(calls).toEqual(['create Sprint 11'])
    expect(result.done.map(({ existed }) => existed)).toEqual([false, true])
  })

  it('stops at the first failure and says which sprint failed', async () => {
    const { client, calls } = fakeClient([], 'Sprint 12')
    const result = await createSprints(client, '', [draft('Sprint 11'), draft('Sprint 12'), draft('Sprint 13')], { addToTeam: true })
    expect(calls).toEqual(['create Sprint 11', 'add id-Sprint 11', 'create Sprint 12'])
    expect(result.done).toHaveLength(1)
    expect(result.failed?.draft.name).toBe('Sprint 12')
  })
})
