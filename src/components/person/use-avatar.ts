import { useQuery } from '@tanstack/react-query'
import { createContext, use } from 'react'

// Loads a photo with the PAT (`client.avatar`); nothing means "no real photo".
// App sets it once, so rows deep in the backlog don't need the client passed down.
export const AvatarLoaderContext = createContext<((imageUrl: string) => Promise<Blob | undefined>) | undefined>(undefined)

// The photo as an object URL, or nothing while it loads or if there is none.
// Each photo is fetched once per session, and a refusal isn't tried again.
export function useAvatar(imageUrl: string | undefined) {
  const loadAvatar = use(AvatarLoaderContext)
  const avatar = useQuery({
    queryKey: ['avatar', imageUrl],
    queryFn: async () => {
      const blob = await loadAvatar!(imageUrl!)
      return blob ? URL.createObjectURL(blob) : null
    },
    enabled: Boolean(imageUrl && loadAvatar),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
  return avatar.data ?? undefined
}
