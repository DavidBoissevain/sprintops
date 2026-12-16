import type { ConnectionData } from './azure-devops.ts'

// The signed-in user, for the account menu at the top right.
export interface Me {
  id: string
  // As Azure DevOps sends it, often "Last, First". The email stands in when there is none.
  name: string
  email?: string
}

export function toMe({ authenticatedUser: user }: ConnectionData): Me {
  const email = user.properties?.Account?.$value?.trim() || undefined
  const name = user.providerDisplayName?.trim() || email || ''
  return { id: user.id, name, email }
}
