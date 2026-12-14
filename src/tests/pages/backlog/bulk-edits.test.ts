import { describe, expect, it } from 'vitest'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import { bulkPatch, changesFor, hasValue, sharedStates, shownValue } from '../../../pages/backlog/bulk-edits.ts'
import { assigneeField, iterationField, noSprintPath, stateField } from '../../../pages/backlog/item-edits.ts'

const effortField = 'Microsoft.VSTS.Scheduling.Effort'
const anna = { displayName: 'Jansen, Anna', uniqueName: 'anna.jansen@example.com' }
const bram = { displayName: 'Bakker, Bram', uniqueName: 'bram.bakker@example.com' }

const node = (id: number, fields: Record<string, unknown> = {}, state = 'New', type = 'Product Backlog Item'): BacklogNode => ({
  id,
  title: `Item ${id}`,
  type,
  state,
  fields,
  children: [],
})

describe('shownValue', () => {
  it('reads State from the row and a person as their unique name', () => {
    const item = node(1, { [assigneeField]: anna, [effortField]: 3 }, 'Approved')

    expect(shownValue(item, stateField)).toBe('Approved')
    expect(shownValue(item, assigneeField)).toBe('anna.jansen@example.com')
    expect(shownValue(item, effortField)).toBe(3)
    expect(shownValue(item, iterationField)).toBeUndefined()
  })
})

describe('hasValue', () => {
  it('compares people by unique name, ignoring case', () => {
    const item = node(1, { [assigneeField]: { ...anna, uniqueName: 'Anna.Jansen@Example.com' } })

    expect(hasValue(item, assigneeField, anna)).toBe(true)
    expect(hasValue(item, assigneeField, bram)).toBe(false)
  })

  it('treats a missing value as empty', () => {
    expect(hasValue(node(1), assigneeField, undefined)).toBe(true)
    expect(hasValue(node(1), effortField, undefined)).toBe(true)
  })
})

describe('changesFor', () => {
  it('leaves out items that already have the value', () => {
    const items = [node(1, {}, 'New'), node(2, {}, 'Done'), node(3, {}, 'New')]

    expect(changesFor(items, stateField, () => 'Done').map(({ node }) => node.id)).toEqual([1, 3])
  })

  it('gives each item its own "No sprint", the root of its own path', () => {
    const items = [
      node(1, { [iterationField]: 'Project\\Sprint 1' }),
      node(2, { [iterationField]: 'Other\\Sprint 4' }),
      node(3, { [iterationField]: 'Project' }),
    ]
    const changes = changesFor(items, iterationField, (item) => noSprintPath(shownValue(item, iterationField) as string))

    expect(changes.map(({ node, edit }) => [node.id, edit.value])).toEqual([
      [1, 'Project'],
      [2, 'Other'],
    ])
  })
})

describe('bulkPatch', () => {
  it('tests the field against what the row showed, without a revision', () => {
    const [change] = changesFor([node(1, {}, 'New')], stateField, () => 'Approved')

    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: '/fields/System.State', value: 'New' },
      { op: 'add', path: '/fields/System.State', value: 'Approved' },
    ])
  })

  it('sends and tests people by unique name', () => {
    const [change] = changesFor([node(1, { [assigneeField]: anna })], assigneeField, () => bram)

    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'anna.jansen@example.com' },
      { op: 'add', path: '/fields/System.AssignedTo', value: 'bram.bakker@example.com' },
    ])
  })

  it('clears with remove', () => {
    const [change] = changesFor([node(1, { [effortField]: 5 })], effortField, () => undefined)

    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: `/fields/${effortField}`, value: 5 },
      { op: 'remove', path: `/fields/${effortField}` },
    ])
  })

  it('has nothing to test when the field was empty', () => {
    const [change] = changesFor([node(1)], effortField, () => 2.5)

    expect(bulkPatch(change)).toEqual([{ op: 'add', path: `/fields/${effortField}`, value: 2.5 }])
  })
})

describe('sharedStates', () => {
  const state = (name: string) => ({ name, color: '', category: '' })
  const feature = ['New', 'In Progress', 'Done'].map(state)
  const backlogItem = ['New', 'Approved', 'Committed', 'Done'].map(state)

  it('keeps the states every type has, in the order of the first type', () => {
    expect(sharedStates([feature, backlogItem]).map(({ name }) => name)).toEqual(['New', 'Done'])
  })

  it('keeps every state for a single type', () => {
    expect(sharedStates([backlogItem])).toEqual(backlogItem)
  })

  it('is empty when the types share no state, or there are none', () => {
    expect(sharedStates([[state('Open')], [state('New')]])).toEqual([])
    expect(sharedStates([])).toEqual([])
  })
})
