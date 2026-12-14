import { describe, expect, it } from 'vitest'
import type { BacklogNode } from '../../../../pages/backlog/backlog-tree.ts'
import { bulkPatch, changesFor, hasValue, inverseChanges, sharedStates, shownValue } from '../../../../pages/backlog/edit/bulk-edits.ts'
import { assigneeField, iterationField, noSprintPath, stateField } from '../../../../pages/backlog/edit/item-edits.ts'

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

  it('sends people by unique name and tests them as "Name <uniqueName>"', () => {
    const [change] = changesFor([node(1, { [assigneeField]: anna })], assigneeField, () => bram)

    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'Jansen, Anna <anna.jansen@example.com>' },
      { op: 'add', path: '/fields/System.AssignedTo', value: 'bram.bakker@example.com' },
    ])
  })

  it('clears an assignee, testing the row\'s identity in its own case', () => {
    const stored = { displayName: 'Jansen, Anna', uniqueName: 'Anna.Jansen@Example.com' }
    const [change] = changesFor([node(1, { [assigneeField]: stored })], assigneeField, () => undefined)

    expect(bulkPatch(change)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'Jansen, Anna <Anna.Jansen@Example.com>' },
      { op: 'remove', path: '/fields/System.AssignedTo' },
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

describe('inverseChanges', () => {
  it('writes the old state back, testing the new one', () => {
    const [undo] = inverseChanges(changesFor([node(1, {}, 'New')], stateField, () => 'Approved'))

    expect(bulkPatch(undo)).toEqual([
      { op: 'test', path: '/fields/System.State', value: 'Approved' },
      { op: 'add', path: '/fields/System.State', value: 'New' },
    ])
  })

  it('puts the old person back, or clears an assignee that was added', () => {
    const [back] = inverseChanges(changesFor([node(1, { [assigneeField]: anna })], assigneeField, () => bram))
    const [cleared] = inverseChanges(changesFor([node(2)], assigneeField, () => bram))

    expect(bulkPatch(back)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'Bakker, Bram <bram.bakker@example.com>' },
      { op: 'add', path: '/fields/System.AssignedTo', value: 'anna.jansen@example.com' },
    ])
    expect(bulkPatch(cleared)).toEqual([
      { op: 'test', path: '/fields/System.AssignedTo', value: 'Bakker, Bram <bram.bakker@example.com>' },
      { op: 'remove', path: '/fields/System.AssignedTo' },
    ])
  })

  it('brings back a cleared effort, with nothing to test', () => {
    const [undo] = inverseChanges(changesFor([node(1, { [effortField]: 5 })], effortField, () => undefined))

    expect(bulkPatch(undo)).toEqual([{ op: 'add', path: `/fields/${effortField}`, value: 5 }])
  })

  it('gives each item its own old iteration', () => {
    const items = [node(1, { [iterationField]: 'Project\\Sprint 1' }), node(2, { [iterationField]: 'Project\\Sprint 2' })]
    const undo = inverseChanges(changesFor(items, iterationField, () => 'Project\\Sprint 3'))

    expect(undo.map(({ node, edit }) => [node.id, shownValue(node, iterationField), edit.value])).toEqual([
      [1, 'Project\\Sprint 3', 'Project\\Sprint 1'],
      [2, 'Project\\Sprint 3', 'Project\\Sprint 2'],
    ])
  })
})
