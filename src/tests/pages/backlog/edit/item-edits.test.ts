import { describe, expect, it } from 'vitest'
import type { BacklogNode } from '../../../../pages/backlog/backlog-tree.ts'
import {
  applyEdit,
  applyToWorkItem,
  descriptionField,
  editableStates,
  fieldPatch,
  iterationOptions,
  parseEffort,
  peopleFromBacklog,
} from '../../../../pages/backlog/edit/item-edits.ts'

const anna = { displayName: 'Jansen, Anna', uniqueName: 'anna.jansen@example.com' }
const bram = { displayName: 'Bakker, Bram', uniqueName: 'bram.bakker@example.com' }

const node = (id: number, fields: Record<string, unknown> = {}, children: BacklogNode[] = []): BacklogNode => ({
  id,
  title: `Item ${id}`,
  type: 'Product Backlog Item',
  state: 'New',
  fields,
  children,
})

describe('fieldPatch', () => {
  it('guards the write with the revision', () => {
    expect(fieldPatch(7, { field: 'System.Title', value: 'New title' })).toEqual([
      { op: 'test', path: '/rev', value: 7 },
      { op: 'add', path: '/fields/System.Title', value: 'New title' },
    ])
  })

  it('sends the unique name for a person', () => {
    expect(fieldPatch(1, { field: 'System.AssignedTo', value: anna })[1]).toEqual({
      op: 'add',
      path: '/fields/System.AssignedTo',
      value: 'anna.jansen@example.com',
    })
  })

  it('writes the description as HTML', () => {
    expect(fieldPatch(3, { field: descriptionField, value: '<p>New <b>text</b></p>' })[1]).toEqual({
      op: 'add',
      path: '/fields/System.Description',
      value: '<p>New <b>text</b></p>',
    })
  })

  it('removes a field that is cleared', () => {
    expect(fieldPatch(1, { field: 'Microsoft.VSTS.Scheduling.Effort', value: undefined })[1]).toEqual({
      op: 'remove',
      path: '/fields/Microsoft.VSTS.Scheduling.Effort',
    })
  })

  it('keeps zero as a value', () => {
    expect(fieldPatch(1, { field: 'Effort', value: 0 })[1]).toEqual({ op: 'add', path: '/fields/Effort', value: 0 })
  })
})

describe('parseEffort', () => {
  it.each([
    ['3', 3],
    ['0', 0],
    ['2.5', 2.5],
    ['2,5', 2.5],
    [' 13 ', 13],
  ])('accepts %s', (text, value) => {
    expect(parseEffort(text)).toEqual({ value })
  })

  it('clears on empty input', () => {
    expect(parseEffort('  ')).toEqual({ value: undefined })
  })

  it.each(['-1', 'abc', '1e3', '0x10', '2.', '.5', '1.2.3'])('rejects %s', (text) => {
    expect(parseEffort(text)).toBeUndefined()
  })
})

describe('editableStates', () => {
  it('leaves out the Removed category', () => {
    const states = [
      { name: 'New', color: 'b2b2b2', category: 'Proposed' },
      { name: 'Done', color: '339933', category: 'Completed' },
      { name: 'Removed', color: 'ffffff', category: 'Removed' },
    ]
    expect(editableStates(states).map(({ name }) => name)).toEqual(['New', 'Done'])
  })
})

describe('peopleFromBacklog', () => {
  it('lists each person once, sorted by first name, from every level', () => {
    const tree = [node(1, { 'System.AssignedTo': anna }, [node(2, { 'System.AssignedTo': bram }), node(3, { 'System.AssignedTo': { ...anna, uniqueName: 'ANNA.JANSEN@example.com' } })]), node(4)]

    expect(peopleFromBacklog(tree)).toEqual([anna, bram])
  })

  it('keeps the id and the photo, and nothing else of the identity', () => {
    const photo = 'https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.anna'
    const tree = [node(1, { 'System.AssignedTo': { ...anna, imageUrl: photo, id: 'guid', descriptor: 'aad.anna' } })]

    expect(peopleFromBacklog(tree)).toStrictEqual([{ ...anna, id: 'guid', imageUrl: photo }])
  })

  it('includes the current assignee when nobody else has them', () => {
    expect(peopleFromBacklog([node(1)], anna)).toEqual([anna])
  })

  it('skips values that are not identities', () => {
    expect(peopleFromBacklog([node(1, { 'System.AssignedTo': 'Jansen, Anna' })])).toEqual([])
  })

  it('adds extra people once each, among the others by first name', () => {
    const cas = { displayName: 'Dijk, Cas', uniqueName: 'cas.dijk@example.com' }
    expect(peopleFromBacklog([node(1, { 'System.AssignedTo': bram })], undefined, [cas, { ...bram, uniqueName: 'BRAM.BAKKER@example.com' }, anna])).toEqual([
      anna,
      bram,
      cas,
    ])
  })
})

describe('iterationOptions', () => {
  const iterations = [
    { id: 's1', name: 'Sprint 1', path: 'Project\\Sprint 1', attributes: { startDate: '2026-10-29T00:00:00Z', finishDate: '2026-11-18T00:00:00Z' } },
    { id: 's2', name: 'Sprint 2', path: 'Project\\Release\\Sprint 2', attributes: {} },
  ]

  it('names the sprints and their dates', () => {
    expect(iterationOptions(iterations, 'Project\\Sprint 1').sprints).toEqual([
      { path: 'Project\\Sprint 1', name: 'Sprint 1', dates: '29 Oct – 18 Nov' },
      { path: 'Project\\Release\\Sprint 2', name: 'Sprint 2', dates: undefined },
    ])
  })

  it('uses the root of the item path for no sprint', () => {
    expect(iterationOptions(iterations, 'Project\\Sprint 1').noSprint).toBe('Project')
    expect(iterationOptions([], 'Project').noSprint).toBe('Project')
  })
})

describe('applyToWorkItem', () => {
  it('sets and clears fields without touching the rest', () => {
    const workItem = { id: 1, rev: 3, fields: { 'System.Title': 'Old', Effort: 5 } }

    expect(applyToWorkItem(workItem, { field: 'System.Title', value: 'New' }).fields).toEqual({ 'System.Title': 'New', Effort: 5 })
    expect(applyToWorkItem(workItem, { field: 'Effort', value: undefined }).fields).toEqual({ 'System.Title': 'Old' })
    expect(workItem.fields).toEqual({ 'System.Title': 'Old', Effort: 5 })
  })
})

describe('applyEdit', () => {
  const tree = [node(1, {}, [node(2, { 'System.AssignedTo': anna, 'System.IterationPath': 'Project' })])]

  it('changes the title and state shown in the row', () => {
    const titled = applyEdit(tree, 2, { field: 'System.Title', value: 'Renamed' })
    const stated = applyEdit(tree, 2, { field: 'System.State', value: 'Committed' })

    expect(titled[0].children[0].title).toBe('Renamed')
    expect(stated[0].children[0].state).toBe('Committed')
  })

  it('changes the assignee name and identity, and clears it', () => {
    const assigned = applyEdit(tree, 2, { field: 'System.AssignedTo', value: bram })[0].children[0]
    expect(assigned.assignedTo).toBe('Bakker, Bram')
    expect(assigned.fields['System.AssignedTo']).toEqual(bram)

    const cleared = applyEdit(tree, 2, { field: 'System.AssignedTo', value: undefined })[0].children[0]
    expect(cleared.assignedTo).toBeUndefined()
    expect(cleared.fields).not.toHaveProperty('System.AssignedTo')
  })

  it('changes a column field such as the iteration', () => {
    const moved = applyEdit(tree, 2, { field: 'System.IterationPath', value: 'Project\\Sprint 1' })
    expect(moved[0].children[0].fields['System.IterationPath']).toBe('Project\\Sprint 1')
  })

  it('leaves other items and the original tree alone', () => {
    const edited = applyEdit(tree, 2, { field: 'System.Title', value: 'Renamed' })
    expect(edited[0].title).toBe('Item 1')
    expect(tree[0].children[0].title).toBe('Item 2')
  })
})
