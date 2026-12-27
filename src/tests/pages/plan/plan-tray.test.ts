import { describe, expect, it } from 'vitest'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import { filterGroups, newChildType, trayGroups, wordsOf } from '../../../pages/plan/plan-tray.ts'

const node = (id: number, type: string, title: string, children: BacklogNode[] = []): BacklogNode => ({
  id,
  title,
  type,
  state: 'New',
  fields: {},
  children,
})

const portfolio = ['Epic', 'Feature']
const planned = new Set([11, 20])
const isPlanned = (item: BacklogNode) => planned.has(item.id)

const tree = [
  node(1, 'Epic', 'Data platform migration', [
    node(10, 'Feature', 'Move ingestion'),
    node(11, 'Feature', 'Retire SSIS jobs'),
    node(12, 'Feature', 'Lineage', [node(120, 'Product Backlog Item', 'A backlog item')]),
  ]),
  node(2, 'Epic', 'Self-service reporting', [node(20, 'Feature', 'Certified datasets')]),
  node(3, 'Epic', 'Cost insight'),
  // A Feature whose Epic is closed, and a backlog item on its own.
  node(30, 'Feature', 'Onboarding docs'),
  node(40, 'Product Backlog Item', 'Loose item'),
]

const ids = (items: BacklogNode[]) => items.map((item) => item.id)

describe('trayGroups', () => {
  const groups = trayGroups(tree, portfolio, 'Epic', isPlanned)

  it('lists each Epic in backlog order with its Features still to plan', () => {
    expect(groups.map((group) => group.epic?.id)).toEqual([1, 2, 3, undefined])
    expect(ids(groups[0].open)).toEqual([10, 12])
    expect(groups[0].plannedCount).toBe(1)
    expect(ids(groups[1].open)).toEqual([])
    expect(groups[1].plannedCount).toBe(1)
    expect(ids(groups[2].open)).toEqual([])
  })

  it('puts Features without an Epic in a last group, and leaves backlog items out', () => {
    expect(groups[3].epic).toBeUndefined()
    expect(ids(groups[3].open)).toEqual([30])
  })

  it('has no last group when every Feature has an Epic', () => {
    expect(trayGroups(tree.slice(0, 3), portfolio, 'Epic', isPlanned)).toHaveLength(3)
  })
})

describe('newChildType', () => {
  const childTypes = { Epic: 'Feature', Feature: 'Product Backlog Item' }

  it('is the type below the top level', () => {
    expect(newChildType('Epic', childTypes, portfolio)).toBe('Feature')
  })

  it('is nothing when the level below is not on the plan', () => {
    expect(newChildType('Feature', childTypes, ['Feature'])).toBeUndefined()
    expect(newChildType(undefined, childTypes, portfolio)).toBeUndefined()
  })
})

describe('filterGroups', () => {
  const groups = trayGroups(tree, portfolio, 'Epic', isPlanned)

  it('keeps every group without a search', () => {
    expect(filterGroups(groups, wordsOf('  '))).toBe(groups)
  })

  it('keeps all Features of an Epic that matches', () => {
    const found = filterGroups(groups, wordsOf('platform'))
    expect(found.map((group) => group.epic?.id)).toEqual([1])
    expect(ids(found[0].open)).toEqual([10, 12])
  })

  it('keeps only the Features that match, under their Epic', () => {
    const found = filterGroups(groups, wordsOf('lineage'))
    expect(found.map((group) => group.epic?.id)).toEqual([1])
    expect(ids(found[0].open)).toEqual([12])
  })

  it('finds by id and needs every word', () => {
    expect(ids(filterGroups(groups, wordsOf('30'))[0].open)).toEqual([30])
    expect(filterGroups(groups, wordsOf('move lineage'))).toEqual([])
  })

  it('drops an Epic whose only match is a planned Feature', () => {
    expect(filterGroups(groups, wordsOf('certified'))).toEqual([])
  })
})
