import { describe, expect, it } from 'vitest'
import type { Iteration } from '../../../lib/azure-devops.ts'
import type { BacklogNode } from '../../../pages/backlog/backlog-tree.ts'
import { datesEdits, inversePlanChange, iterationOffPlan, planPatch, removeEdits, spanOf, sprintSpans, type SprintSpans } from '../../../pages/plan/plan-dates.ts'
import { dayOf } from '../../../lib/sprint-dates.ts'
import type { Span } from '../../../pages/plan/plan-layout.ts'

const START = 'Microsoft.VSTS.Scheduling.StartDate'
const TARGET = 'Microsoft.VSTS.Scheduling.TargetDate'
const ITERATION = 'System.IterationPath'
const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const node = (fields: Record<string, unknown> = {}): BacklogNode => ({
  id: 7,
  title: 'Feature',
  type: 'Feature',
  state: 'New',
  fields,
  children: [],
})

const iteration = (name: string, attributes: Iteration['attributes']): Iteration => ({ id: name, name, path: `Fabrikam\\${name}`, attributes })
const sprints = sprintSpans([
  iteration('Sprint 1', { startDate: '2027-01-04T00:00:00Z', finishDate: '2027-01-24T00:00:00Z' }),
  iteration('Sprint 2', { startDate: '2027-01-25T00:00:00Z', finishDate: '2027-02-14T00:00:00Z' }),
  iteration('Someday', {}),
])

// The PATCH that places an item, or takes it off the plan.
const datesPatch = (item: BacklogNode, span: Span | undefined) => planPatch({ node: item, edits: datesEdits(item, span) })
const removePatch = (item: BacklogNode, spans: SprintSpans) => planPatch({ node: item, edits: removeEdits(item, spans) })

describe('spanOf', () => {
  it('runs from the start date to the day after the target date', () => {
    expect(spanOf(node({ [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }), sprints)).toEqual({
      from: d('2027-01-04'),
      to: d('2027-01-25'),
    })
  })

  it('reads a date stored the evening before as its own day', () => {
    expect(spanOf(node({ [START]: '2027-01-03T23:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }), sprints)?.from).toBe(d('2027-01-04'))
  })

  const second = { from: d('2027-01-25'), to: d('2027-02-15') }

  it('puts an item without dates across its sprint', () => {
    expect(spanOf(node({ [ITERATION]: 'Fabrikam\\Sprint 2' }), sprints)).toEqual(second)
  })

  it("runs from a lone start date to the sprint's end", () => {
    expect(spanOf(node({ [ITERATION]: 'Fabrikam\\Sprint 2', [START]: '2027-01-03T23:00:00Z' }), sprints)).toEqual({ from: d('2027-01-04'), to: second.to })
  })

  it("runs from the sprint's start to a lone target date", () => {
    expect(spanOf(node({ [ITERATION]: 'Fabrikam\\Sprint 2', [TARGET]: '2027-03-01T00:00:00Z' }), sprints)).toEqual({ from: second.from, to: d('2027-03-02') })
  })

  it('stays across the sprint when a lone date would end it before it starts', () => {
    expect(spanOf(node({ [ITERATION]: 'Fabrikam\\Sprint 2', [START]: '2027-02-15T00:00:00Z' }), sprints)).toEqual(second)
    expect(spanOf(node({ [ITERATION]: 'Fabrikam\\Sprint 2', [TARGET]: '2027-01-24T00:00:00Z' }), sprints)).toEqual(second)
  })

  it('goes by the dates when it has both, whatever its sprint', () => {
    const planned = node({ [ITERATION]: 'Fabrikam\\Sprint 2', [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' })
    expect(spanOf(planned, sprints)).toEqual({ from: d('2027-01-04'), to: d('2027-01-25') })
  })

  it('leaves an item without both dates or a dated sprint of the team off the plan', () => {
    expect(spanOf(node(), sprints)).toBeUndefined()
    expect(spanOf(node({ [START]: '2027-01-04T00:00:00Z' }), sprints)).toBeUndefined()
    expect(spanOf(node({ [TARGET]: '2027-01-24T00:00:00Z' }), sprints)).toBeUndefined()
    for (const path of ['Fabrikam', 'Fabrikam\\Someday', 'Fabrikam\\Other team']) {
      expect(spanOf(node({ [ITERATION]: path }), sprints)).toBeUndefined()
    }
  })
})

describe('datesEdits', () => {
  const span = { from: d('2027-01-04'), to: d('2027-01-25') }

  it('adds both dates to an item without them, with nothing to test', () => {
    expect(datesPatch(node(), span)).toEqual([
      { op: 'add', path: `/fields/${START}`, value: '2027-01-04T00:00:00Z' },
      { op: 'add', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
    ])
  })

  it('leaves the sprint alone when an item placed by it is moved', () => {
    expect(datesPatch(node({ [ITERATION]: 'Fabrikam\\Sprint 2' }), span).map(({ path }) => path)).toEqual([`/fields/${START}`, `/fields/${TARGET}`])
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

describe('removeEdits', () => {
  const dates = { [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' }
  const clearSprint = [
    { op: 'test', path: `/fields/${ITERATION}`, value: 'Fabrikam\\Sprint 2' },
    { op: 'add', path: `/fields/${ITERATION}`, value: 'Fabrikam' },
  ]

  it('clears the sprint of an item without dates', () => {
    expect(removePatch(node({ [ITERATION]: 'Fabrikam\\Sprint 2' }), sprints)).toEqual(clearSprint)
  })

  it('clears the dates and the sprint in one patch', () => {
    const planned = node({ ...dates, [ITERATION]: 'Fabrikam\\Sprint 2' })
    expect(removePatch(planned, sprints)).toEqual([...datesPatch(planned, undefined), ...clearSprint])
  })

  it("keeps an iteration that wouldn't put the item back on the plan", () => {
    for (const path of ['Fabrikam', 'Fabrikam\\Someday', 'Fabrikam\\Other team']) {
      const planned = node({ ...dates, [ITERATION]: path })
      expect(removePatch(planned, sprints)).toEqual(datesPatch(planned, undefined))
      expect(iterationOffPlan(planned, sprints)).toBeUndefined()
    }
  })
})

describe('inversePlanChange', () => {
  const span = { from: d('2027-01-25'), to: d('2027-02-15') }
  const undoPatch = (item: BacklogNode, edits: ReturnType<typeof datesEdits>) => planPatch(inversePlanChange({ node: item, edits }))

  it('puts moved dates back as they were stored, testing the ones the move wrote', () => {
    const planned = node({ [START]: '2027-01-03T23:00:00Z', [TARGET]: '2027-01-24T00:00:00Z' })
    expect(undoPatch(planned, datesEdits(planned, span))).toEqual([
      { op: 'test', path: `/fields/${START}`, value: '2027-01-25T00:00:00Z' },
      { op: 'add', path: `/fields/${START}`, value: '2027-01-03T23:00:00Z' },
      { op: 'test', path: `/fields/${TARGET}`, value: '2027-02-14T00:00:00Z' },
      { op: 'add', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
    ])
  })

  it('leaves a date the resize did not write alone', () => {
    const planned = node({ [START]: '2027-01-25T00:00:00Z', [TARGET]: '2027-01-30T00:00:00Z' })
    expect(undoPatch(planned, datesEdits(planned, span)).map(({ path }) => path)).toEqual([`/fields/${TARGET}`, `/fields/${TARGET}`])
  })

  it('removes the dates again from an item that had none', () => {
    expect(undoPatch(node(), datesEdits(node(), span))).toEqual([
      { op: 'test', path: `/fields/${START}`, value: '2027-01-25T00:00:00Z' },
      { op: 'remove', path: `/fields/${START}` },
      { op: 'test', path: `/fields/${TARGET}`, value: '2027-02-14T00:00:00Z' },
      { op: 'remove', path: `/fields/${TARGET}` },
    ])
  })

  it('puts back the dates and sprint of an item taken off the plan', () => {
    const planned = node({ [START]: '2027-01-04T00:00:00Z', [TARGET]: '2027-01-24T00:00:00Z', [ITERATION]: 'Fabrikam\\Sprint 2' })
    expect(undoPatch(planned, removeEdits(planned, sprints))).toEqual([
      { op: 'add', path: `/fields/${START}`, value: '2027-01-04T00:00:00Z' },
      { op: 'add', path: `/fields/${TARGET}`, value: '2027-01-24T00:00:00Z' },
      { op: 'test', path: `/fields/${ITERATION}`, value: 'Fabrikam' },
      { op: 'add', path: `/fields/${ITERATION}`, value: 'Fabrikam\\Sprint 2' },
    ])
  })
})
