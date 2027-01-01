import { describe, expect, it } from 'vitest'
import { firstNameFirst, formatDate, formatSprintDates, initials, progressOf } from '../../lib/presentation.ts'

describe('firstNameFirst', () => {
  it('turns "Last, First" around without the comma', () => {
    expect(firstNameFirst('Jansen, Anna')).toBe('Anna Jansen')
    expect(firstNameFirst('de Vries, Lotte')).toBe('Lotte de Vries')
    expect(firstNameFirst('Berg, Piet van den')).toBe('Piet van den Berg')
  })

  it('leaves names without exactly one comma alone', () => {
    expect(firstNameFirst('Anna Jansen')).toBe('Anna Jansen')
    expect(firstNameFirst('Admin')).toBe('Admin')
  })
})

describe('initials', () => {
  it('reads Azure DevOps names in "Last, First" order', () => {
    expect(initials('Jansen, Anna')).toBe('AJ')
  })

  it('uses the surname when the given part has a suffix', () => {
    expect(initials('Berg, Piet van den')).toBe('PB')
  })

  it('handles names without a comma', () => {
    expect(initials('Anna Jansen')).toBe('AJ')
    expect(initials('Admin')).toBe('A')
  })
})

describe('progressOf', () => {
  it('treats unknown states as not started', () => {
    expect(progressOf('New')).toBe(0)
    expect(progressOf('Something custom')).toBe(0)
  })

  it('moves forward through the workflow', () => {
    expect(progressOf('Approved')).toBeLessThan(progressOf('Committed'))
    expect(progressOf('Committed')).toBeLessThan(progressOf('Done'))
  })

  it('places the states of other processes by their category', () => {
    const agile = { New: 'Proposed', Active: 'InProgress', Resolved: 'InProgress', Closed: 'Completed' }
    expect(['New', 'Active', 'Resolved', 'Closed'].map((state) => progressOf(state, agile))).toEqual([0, 0.5, 0.75, 1])

    const basic = { 'To Do': 'Proposed', Doing: 'InProgress', Done: 'Completed' }
    expect(['To Do', 'Doing', 'Done'].map((state) => progressOf(state, basic))).toEqual([0, 0.5, 1])
  })

  it('keeps Approved ahead of New, though both are Proposed', () => {
    expect(progressOf('Approved', { New: 'Proposed', Approved: 'Proposed' })).toBe(0.25)
  })
})

describe('formatDate', () => {
  const now = new Date('2026-11-01T12:00:00Z')

  it('leaves out the current year', () => {
    expect(formatDate('2026-10-12T12:00:00Z', now)).toBe('12 Oct')
  })

  it('shows any other year', () => {
    expect(formatDate('2025-10-12T12:00:00Z', now)).toBe('12 Oct 2025')
  })
})

describe('formatSprintDates', () => {
  it('reads midnight UTC as that same day, wherever the viewer is', () => {
    expect(formatSprintDates('2026-10-29T00:00:00Z', '2026-11-18T00:00:00Z')).toBe('29 Oct – 18 Nov')
  })
})
