import { retryOnReset, type AzureDevOpsClient, type Identity, type TeamMemberCapacity } from '../../../lib/azure-devops.ts'
import { carriedOver, weekdayNumbers, type CapacityData } from './capacity-logic.ts'

export type CapacityClient = Pick<AzureDevOpsClient, 'teamKey' | 'capacities' | 'teamDaysOff' | 'teamSettings' | 'teamMembers'>

// Every sprint's capacity of the team; the sprint's id comes last.
export const capacityKey = (client: Pick<AzureDevOpsClient, 'teamKey'>, iterationId?: string) =>
  iterationId ? ['capacity', ...client.teamKey, iterationId] : ['capacity', ...client.teamKey]

// Who carries over only adds names, so the page still opens without it.
async function orNone<T>(read: () => Promise<T[]>) {
  try {
    return await retryOnReset(read)
  } catch {
    return [] as T[]
  }
}

// A sprint's capacity, its team days off and the team's working days. People without a
// record come from the team's direct members and the previous sprint (D82).
export async function loadCapacity(client: CapacityClient, iterationId: string, previousId?: string): Promise<CapacityData> {
  const [current, teamDaysOff, settings, direct, previous] = await Promise.all([
    retryOnReset(() => client.capacities(iterationId)),
    retryOnReset(() => client.teamDaysOff(iterationId)),
    retryOnReset(() => client.teamSettings()),
    orNone<Identity>(async () => (await client.teamMembers()).value.map(({ identity }) => identity)),
    previousId ? orNone<TeamMemberCapacity>(async () => (await client.capacities(previousId)).teamMembers) : [],
  ])
  return {
    members: carriedOver(current.teamMembers, previous, direct),
    teamDaysOff: teamDaysOff.daysOff,
    workingDays: weekdayNumbers(settings.workingDays),
  }
}
