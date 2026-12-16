import { describe, expect, it } from 'vitest'
import type { Plan } from '../../../lib/azure-devops.ts'
import { dayOf } from '../../../pages/plan/plan-layout.ts'
import {
  defaultMilestonePlan,
  includesTeam,
  isRevisionConflict,
  milestoneLabelMax,
  milestonesUpdate,
  newMilestonePlan,
  toMilestones,
} from '../../../pages/plan/plan-milestones.ts'

const d = (date: string) => dayOf(`${date}T00:00:00Z`)
const plan = (properties: Plan['properties'] = {}): Plan =>
  ({
    id: 'p1',
    name: 'Roadmap',
    description: 'Our plan',
    revision: 4,
    type: 'deliveryTimelineView',
    properties,
  }) as Plan

describe('toMilestones', () => {
  it('reads the markers as days, sorted by date', () => {
    const markers = [
      { date: '2027-03-01T00:00:00Z', label: 'Later', color: '#2E7DD2' },
      { date: '2027-01-15T00:00:00Z', label: 'Sooner', color: '#E87025' },
    ]
    expect(toMilestones(plan({ markers }))).toEqual([
      { label: 'Sooner', day: d('2027-01-15'), color: '#E87025' },
      { label: 'Later', day: d('2027-03-01'), color: '#2E7DD2' },
    ])
  })

  it('is empty without a plan or markers', () => {
    expect(toMilestones(undefined)).toEqual([])
    expect(toMilestones(plan())).toEqual([])
  })
})

describe('milestonesUpdate', () => {
  it('sends the plan back with its revision and only the markers changed', () => {
    const mappings = [{ teamId: 't1', categoryReferenceName: 'Microsoft.FeatureCategory' }]
    const update = milestonesUpdate(plan({ teamBacklogMappings: mappings, markers: [] }), [
      { label: 'Go live', day: d('2027-02-01'), color: '#339947' },
    ])
    expect(update).toEqual({
      name: 'Roadmap',
      description: 'Our plan',
      revision: 4,
      properties: {
        teamBacklogMappings: mappings,
        markers: [{ label: 'Go live', date: '2027-02-01T00:00:00Z', color: '#339947' }],
      },
    })
  })

  it('cuts labels to what Azure DevOps accepts', () => {
    const update = milestonesUpdate(plan(), [{ label: 'x'.repeat(80), day: d('2027-02-01'), color: '#339947' }])
    expect(update.properties.markers?.[0].label).toHaveLength(milestoneLabelMax)
  })
})

describe('newMilestonePlan', () => {
  it('makes a plan of the team’s Features without markers', () => {
    const create = newMilestonePlan('Lynx', 't1')
    expect(create.name).toBe('Lynx delivery plan')
    expect(create.properties.teamBacklogMappings).toEqual([{ teamId: 't1', categoryReferenceName: 'Microsoft.FeatureCategory' }])
    expect(create.properties.markers).toBeUndefined()
  })
})

describe('includesTeam', () => {
  const withTeam = plan({
    teamBacklogMappings: [{ teamId: 't1', categoryReferenceName: 'Microsoft.EpicCategory' }],
  })

  it('is true when one of the plan’s rows is the team', () => {
    expect(includesTeam(withTeam, 't1')).toBe(true)
  })

  it('is false for another team, no team id or no plan', () => {
    expect(includesTeam(withTeam, 't2')).toBe(false)
    expect(includesTeam(withTeam, undefined)).toBe(false)
    expect(includesTeam(undefined, 't1')).toBe(false)
  })
})

describe('defaultMilestonePlan', () => {
  const mapped = (id: string, name: string, teamId: string): Plan =>
    ({ ...plan({ teamBacklogMappings: [{ teamId, categoryReferenceName: 'Microsoft.FeatureCategory' }] }), id, name }) as Plan
  const a = mapped('a', 'Roadmap', 't1')
  const b = mapped('b', 'Release train', 't1')
  const other = mapped('c', 'Other team', 't2')

  it('takes the plan named after the team, without reading details', () => {
    const own = { id: 'own', name: 'Lynx delivery plan' }
    expect(defaultMilestonePlan([a, own], 'Lynx', undefined, undefined)).toBe('own')
  })

  it('takes the one plan that includes the team', () => {
    expect(defaultMilestonePlan([a, other], 'Lynx', 't1', [a, other])).toBe('a')
  })

  it('takes none with several, or while details or the team load', () => {
    expect(defaultMilestonePlan([a, b], 'Lynx', 't1', [a, b])).toBeUndefined()
    expect(defaultMilestonePlan([a], 'Lynx', 't1', undefined)).toBeUndefined()
    expect(defaultMilestonePlan([a], 'Lynx', undefined, [a])).toBeUndefined()
    expect(defaultMilestonePlan(undefined, 'Lynx', 't1', undefined)).toBeUndefined()
  })
})

describe('isRevisionConflict', () => {
  it('spots the outdated revision error', () => {
    expect(isRevisionConflict('VS403179: The plan was updated by someone else')).toBe(true)
    expect(isRevisionConflict('VS403351: Test failed')).toBe(false)
    expect(isRevisionConflict(undefined)).toBe(false)
  })
})
