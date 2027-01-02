import { describe, expect, it } from 'vitest'
import type { WorkItemComment } from '../../../../lib/azure-devops.ts'
import { matchPeople, mentionPeople, mentionValue } from '../../../../pages/backlog/item-dialog/mentions.ts'

const anna = { id: 'a', displayName: 'Jansen, Anna', uniqueName: 'anna@example.com' }
const bram = { id: 'b', displayName: 'de Vries, Bram', uniqueName: 'bram@example.com' }
const comment = (createdBy: WorkItemComment['createdBy']): WorkItemComment => ({ id: 1, text: '', renderedText: '', createdDate: '2027-01-01', createdBy })

describe('mentionPeople', () => {
  it('adds the people who commented, once each, by first name', () => {
    expect(mentionPeople([bram], [comment(anna), comment(bram), comment(anna)]).map(({ id }) => id)).toEqual(['a', 'b'])
  })

  it('leaves out people without an id, who cannot be mentioned', () => {
    expect(mentionPeople([{ displayName: 'Dijk, Cas', uniqueName: 'cas@example.com' }])).toEqual([])
  })
})

describe('matchPeople', () => {
  const people = mentionPeople([anna, bram])
  const found = (query: string) => matchPeople(people, query).map(({ id }) => id)

  it('offers everyone before a name is typed', () => {
    expect(found('')).toEqual(['a', 'b'])
  })

  it('finds the start of any part of the name, in any case', () => {
    expect(found('br')).toEqual(['b'])
    expect(found('VRI')).toEqual(['b'])
    expect(found('bram de v')).toEqual(['b'])
  })

  it('does not find the middle of a word', () => {
    expect(found('ansen')).toEqual([])
  })
})

it('names a person as Azure DevOps does', () => {
  expect(mentionValue(anna)).toBe('version:2.0,a')
})
