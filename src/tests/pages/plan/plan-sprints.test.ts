import { describe, expect, it } from 'vitest'
import type { IterationNode } from '../../../lib/azure-devops.ts'
import { dayOf } from '../../../pages/plan/plan-layout.ts'
import { existingNode, parentPathOf, sprintNode } from '../../../pages/plan/plan-sprints.ts'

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
    expect(sprintNode({ key: '2027-01-13', name: 'Sprint 21', start: d('2027-01-13'), end: d('2027-02-09') })).toEqual({
      name: 'Sprint 21',
      attributes: { startDate: '2027-01-13T00:00:00Z', finishDate: '2027-02-09T00:00:00Z' },
    })
  })
})
