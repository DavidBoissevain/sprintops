import { retryOnReset, type AzureDevOpsClient, type Identity } from '../../../lib/azure-devops.ts'
import { weekdayNumbers, type CapacityData } from './capacity-logic.ts'

export type CapacityClient = Pick<AzureDevOpsClient, 'teamKey' | 'capacities' | 'teamDaysOff' | 'teamSettings' | 'teamMembers'>

// Every sprint's capacity of the team; the sprint's id comes last.
export const capacityKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, iterationId?: string) =>
  iterationId ? ['capacity', ...client.teamKey, iterationId] : ['capacity', ...client.teamKey]

export const teamMembersKey = (client: Pick<AzureDevOpsClient, 'teamKey'>) => ['team-members', ...client.teamKey]

// A sprint's capacity, its team days off and the team's working days. Only the people
// with a record in this sprint are shown; nobody is carried over (D83).
export async function loadCapacity(client: CapacityClient, iterationId: string): Promise<CapacityData> {
  const [current, teamDaysOff, settings] = await Promise.all([
    retryOnReset(() => client.capacities(iterationId)),
    retryOnReset(() => client.teamDaysOff(iterationId)),
    retryOnReset(() => client.teamSettings()),
  ])
  return {
    members: current.teamMembers.map(({ teamMember, activities, daysOff }) => ({ person: teamMember, activities, daysOff })),
    teamDaysOff: teamDaysOff.daysOff,
    workingDays: weekdayNumbers(settings.workingDays),
  }
}

// The team's direct members, which "Add people" offers next to the backlog's assignees.
// Groups are left out: a team can have them as members.
export async function loadTeamMembers(client: Pick<CapacityClient, 'teamMembers'>): Promise<Identity[]> {
  const { value } = await retryOnReset(() => client.teamMembers())
  return value
    .filter(({ identity }) => !identity.isContainer)
    .map(({ identity: { id, displayName, uniqueName, imageUrl } }) => ({ id, displayName, uniqueName, ...(imageUrl !== undefined && { imageUrl }) }))
}

export type RemoveClient = Pick<AzureDevOpsClient, 'capacities' | 'replaceCapacities'>

// Takes a person out of the sprint. Azure DevOps can't delete one record, so the sprint's
// records are read again and put back without theirs; the fresh read keeps what others
// changed meanwhile (D83). Nothing is written when they have no record left.
export async function removeMember(client: RemoveClient, iterationId: string, memberId: string) {
  const { teamMembers } = await retryOnReset(() => client.capacities(iterationId))
  const id = memberId.toLowerCase()
  const rest = teamMembers.filter(({ teamMember }) => teamMember.id.toLowerCase() !== id)
  if (rest.length === teamMembers.length) return
  await client.replaceCapacities(iterationId, rest)
}
