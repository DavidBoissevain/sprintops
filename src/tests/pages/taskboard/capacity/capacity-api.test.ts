import { describe, expect, it, vi } from 'vitest'
import { AzureDevOpsError, type TeamMemberCapacity } from '../../../../lib/azure-devops.ts'
import { loadCapacity, loadTeamMembers, removeMember, type CapacityClient } from '../../../../pages/taskboard/capacity/capacity-api.ts'

const person = (id: string, displayName: string) => ({ id, displayName, uniqueName: `${id}@example.com` })
const record = (id: string, name: string, hours: number): TeamMemberCapacity => ({
  teamMember: person(id, name),
  activities: [{ name: '', capacityPerDay: hours }],
  daysOff: [],
})

function fakeClient(overrides: Partial<CapacityClient> = {}): CapacityClient {
  const capacities: Record<string, TeamMemberCapacity[]> = {
    current: [record('a', 'Jansen, Anna', 8)],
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
  it('shows only the people with a record in the sprint', async () => {
    const teamMembers = vi.fn(fakeClient().teamMembers)
    const data = await loadCapacity(fakeClient({ teamMembers }), 'current')
    expect(data.workingDays).toEqual([1, 2, 3, 4])
    expect(data.teamDaysOff).toHaveLength(1)
    expect(data.members).toEqual([{ person: person('a', 'Jansen, Anna'), activities: [{ name: '', capacityPerDay: 8 }], daysOff: [] }])
    expect(teamMembers).not.toHaveBeenCalled()
  })

  it('starts a new sprint with nobody', async () => {
    const data = await loadCapacity(fakeClient(), 'new')
    expect(data.members).toEqual([])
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

describe('loadTeamMembers', () => {
  it('reads the team’s direct members as people', async () => {
    expect(await loadTeamMembers(fakeClient())).toEqual([person('c', 'Bakker, Lotte')])
  })

  it('leaves groups out', async () => {
    const client = fakeClient({
      teamMembers: async () => ({ value: [{ identity: { ...person('g', '[Project]\\Team'), isContainer: true } }, { identity: { ...person('c', 'Bakker, Lotte'), isContainer: false } }] }),
    })
    expect(await loadTeamMembers(client)).toEqual([person('c', 'Bakker, Lotte')])
  })
})

describe('removeMember', () => {
  const removeClient = (members: TeamMemberCapacity[]) => ({
    capacities: vi.fn(async () => ({ teamMembers: members })),
    replaceCapacities: vi.fn(async () => ({ count: 0, value: [] })),
  })

  it('puts back the sprint’s fresh records without them', async () => {
    const client = removeClient([record('A', 'Jansen, Anna', 8), record('b', 'de Vries, Bram', 6)])
    await removeMember(client, 'current', 'a')
    expect(client.capacities).toHaveBeenCalledWith('current')
    expect(client.replaceCapacities).toHaveBeenCalledWith('current', [record('b', 'de Vries, Bram', 6)])
  })

  it('writes nothing when they have no record left', async () => {
    const client = removeClient([record('b', 'de Vries, Bram', 6)])
    await removeMember(client, 'current', 'a')
    expect(client.replaceCapacities).not.toHaveBeenCalled()
  })

  it('can take out the last person', async () => {
    const client = removeClient([record('a', 'Jansen, Anna', 8)])
    await removeMember(client, 'current', 'a')
    expect(client.replaceCapacities).toHaveBeenCalledWith('current', [])
  })
})
