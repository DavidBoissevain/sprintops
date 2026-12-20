import { describe, expect, it } from 'vitest'
import { AzureDevOpsError, type TeamMemberCapacity } from '../../../../lib/azure-devops.ts'
import { loadCapacity, type CapacityClient } from '../../../../pages/taskboard/capacity/capacity-api.ts'

const person = (id: string, displayName: string) => ({ id, displayName, uniqueName: `${id}@example.com` })
const record = (id: string, name: string, hours: number): TeamMemberCapacity => ({
  teamMember: person(id, name),
  activities: [{ name: '', capacityPerDay: hours }],
  daysOff: [],
})

function fakeClient(overrides: Partial<CapacityClient> = {}): CapacityClient {
  const capacities: Record<string, TeamMemberCapacity[]> = {
    current: [record('a', 'Jansen, Anna', 8)],
    previous: [record('a', 'Jansen, Anna', 6), record('b', 'de Vries, Bram', 6)],
  }
  return {
    teamKey: ['Fabrikam', 'Data team'],
    capacities: async (id) => ({ teamMembers: capacities[id] ?? [] }),
    teamDaysOff: async () => ({ daysOff: [{ start: '2026-12-25T00:00:00Z', end: '2026-12-25T00:00:00Z' }] }),
    teamSettings: async () => ({ backlogIteration: { name: 'Fabrikam', path: '' }, workingDays: ['monday', 'tuesday', 'wednesday', 'thursday'] }),
    teamMembers: async () => ({ value: [{ identity: person('c', 'Bakker, Lotte') }] }),
    ...overrides,
  }
}

describe('loadCapacity', () => {
  it('reads the sprint and carries the team over', async () => {
    const data = await loadCapacity(fakeClient(), 'current', 'previous')
    expect(data.workingDays).toEqual([1, 2, 3, 4])
    expect(data.teamDaysOff).toHaveLength(1)
    expect(data.members.map(({ person: { id }, saved, activities }) => [id, saved, activities.length])).toEqual([
      ['a', true, 1],
      ['c', false, 0],
      ['b', false, 0],
    ])
  })

  it('skips the previous sprint for the first one', async () => {
    const data = await loadCapacity(fakeClient(), 'current')
    expect(data.members.map(({ person }) => person.id)).toEqual(['a', 'c'])
  })

  it('still opens when the team members or the previous sprint can’t be read', async () => {
    const failing = async () => {
      throw new AzureDevOpsError(403, 'Forbidden')
    }
    const data = await loadCapacity(fakeClient({ teamMembers: failing }), 'current', 'previous')
    expect(data.members.map(({ person }) => person.id)).toEqual(['a', 'b'])
  })

  it('fails when the sprint’s own capacity can’t be read', async () => {
    const client = fakeClient({
      capacities: async () => {
        throw new AzureDevOpsError(500, 'Server error')
      },
    })
    await expect(loadCapacity(client, 'current')).rejects.toThrow('Server error')
  })
})
