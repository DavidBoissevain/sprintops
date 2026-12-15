import { describe, expect, it } from 'vitest'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import { datesPatch, spanOf } from '../../../pages/plan/plan-dates.ts'
import { dayOf } from '../../../pages/plan/plan-layout.ts'

const START = 'Microsoft.VSTS.Scheduling.StartDate'
const TARGET = 'Microsoft.VSTS.Scheduling.TargetDate'
const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const node = (fields: Record<string, unknown> = {}): BacklogNode => ({
  id: 7,
  title: 'Feature',
  type: 'Feature',
  state: 'New',
  fields,
  children: [],
})

describe('spanOf', () => {
  it('runs from the start date to the day after the target date', () => {
    expect(spanOf(node({ [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }))).toEqual({
      from: d('2027-01-04'),
      to: d('2027-01-25'),
    })
  })

  it('reads a date stored the evening before as its own day', () => {
    expect(spanOf(node({ [START]: '2027-01-03T23:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }))?.from).toBe(d('2027-01-04'))
  })

  it('leaves an item without both dates off the plan', () => {
    expect(spanOf(node({ [START]: '2027-01-04T00:00:00Z' }))).toBeUndefined()
    expect(spanOf(node())).toBeUndefined()
  })
})

describe('datesPatch', () => {
  const span = { from: d('2027-01-04'), to: d('2027-01-25') }

  it('adds both dates to an item without them, with nothing to test', () => {
    expect(datesPatch(node(), span)).toEqual([
      { op: 'add', path: `/fields/${START}`, value: '2027-01-04T00:00:00Z' },
      { op: 'add', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
    ])
  })

  it('tests the shown value of a date it changes and leaves a date that keeps its day alone', () => {
    const planned = node({ [START]: '2027-01-03T23:00:00Z', [TARGET]: '2027-01-10T00:00:00Z' })
    expect(datesPatch(planned, span)).toEqual([
      { op: 'test', path: `/fields/${TARGET}`, value: '2027-01-10T00:00:00Z' },
      { op: 'add', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
    ])
  })

  it('removes both dates to take an item off the plan', () => {
    const planned = node({ [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' })
    expect(datesPatch(planned, undefined)).toEqual([
      { op: 'test', path: `/fields/${START}`, value: '2027-01-04T00:00:00Z' },
      { op: 'remove', path: `/fields/${START}` },
      { op: 'test', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
      { op: 'remove', path: `/fields/${TARGET}` },
    ])
  })

  it('sends nothing when nothing changes', () => {
    expect(datesPatch(node({ [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }), span)).toEqual([])
    expect(datesPatch(node(), undefined)).toEqual([])
  })
})
