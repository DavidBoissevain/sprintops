import { useQuery } from '@tanstack/react-query'
import type { AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { toMe } from '../../lib/me.ts'

export type MeClient = Pick<AzureDevOpsClient, 'connectionData' | 'picture'>

// The signed-in user and their photo, if they have one.
export function useMe(client: MeClient) {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => toMe(await client.connectionData()),
    staleTime: Infinity,
  })

  // Whether the PAT may read a person's photo is untested, so initials stay as the fallback.
  const id = me.data?.id
  const picture = useQuery({
    queryKey: ['me-picture', id],
    queryFn: async () => {
      const blob = await client.picture(id!)
      return blob ? URL.createObjectURL(blob) : null
    },
    enabled: Boolean(id),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })

  return { me: me.data, photo: picture.data ?? undefined }
}
