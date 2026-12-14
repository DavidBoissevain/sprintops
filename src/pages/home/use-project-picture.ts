import { useQuery } from '@tanstack/react-query'
import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'

export type PictureClient = Pick<AzureDevOpsClient, 'project' | 'teamPicture'>

// The single project, for its default team. Shared by the picture and by opening a
// project you're in no team of.
export const projectDetailsQuery = (client: Pick<AzureDevOpsClient, 'project'>, projectId: string) => ({
  queryKey: ['project', projectId],
  queryFn: () => retryOnReset(() => client.project(projectId)),
  staleTime: Infinity,
  gcTime: Infinity,
})

// The project's picture as an object URL. `settled` turns true once it's clear
// whether there is one, so the card shows initials only when there isn't (D64).
export function useProjectPicture(client: PictureClient, projectId: string) {
  const details = useQuery(projectDetailsQuery(client, projectId))
  const teamId = details.data?.defaultTeam?.id
  const picture = useQuery({
    queryKey: ['team-picture', teamId],
    queryFn: async () => {
      const blob = await client.teamPicture(teamId!)
      return blob ? URL.createObjectURL(blob) : null
    },
    enabled: Boolean(teamId),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
  const settled = details.isError || (details.isSuccess && !teamId) || !picture.isPending
  return { url: picture.data ?? undefined, settled }
}
