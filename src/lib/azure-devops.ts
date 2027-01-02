import type { Connection } from '../config.ts'
import type { TokenProvider } from './token-provider.ts'
import { analyticsEndpoints } from './azure-devops/analytics.ts'
import { attachmentEndpoints } from './azure-devops/attachments.ts'
import { capacityEndpoints } from './azure-devops/capacity.ts'
import { createApi } from './azure-devops/http.ts'
import { iterationNodeEndpoints } from './azure-devops/iteration-nodes.ts'
import { peopleEndpoints } from './azure-devops/people.ts'
import { planEndpoints } from './azure-devops/plans.ts'
import { projectEndpoints } from './azure-devops/projects.ts'
import { taskboardEndpoints } from './azure-devops/taskboard.ts'
import { teamSettingsEndpoints } from './azure-devops/team-settings.ts'
import { workItemEndpoints } from './azure-devops/work-items.ts'

// The one client the app uses. Each area's endpoints and types live in
// `./azure-devops/`; import them from here.
export function createClient(tokens: TokenProvider, connection: Connection) {
  const api = createApi(tokens, connection)
  return {
    // Team-scoped query keys include this, so each team keeps its own cache.
    teamKey: [connection.project, connection.team] as const,
    ...projectEndpoints(api),
    ...peopleEndpoints(api),
    ...teamSettingsEndpoints(api),
    ...workItemEndpoints(api),
    ...attachmentEndpoints(api),
    ...taskboardEndpoints(api),
    ...capacityEndpoints(api),
    ...analyticsEndpoints(api),
    ...iterationNodeEndpoints(api),
    ...planEndpoints(api),
  }
}

export type AzureDevOpsClient = ReturnType<typeof createClient>

export { AzureDevOpsError, retryOnReset } from './azure-devops/http.ts'
export { avatarDescriptor, isAttachmentUrl, isOrganizationUrl } from './azure-devops/urls.ts'
export type * from './azure-devops/analytics.ts'
export type * from './azure-devops/attachments.ts'
export type * from './azure-devops/capacity.ts'
export type * from './azure-devops/iteration-nodes.ts'
export type * from './azure-devops/people.ts'
export type * from './azure-devops/plans.ts'
export type * from './azure-devops/projects.ts'
export type * from './azure-devops/taskboard.ts'
export type * from './azure-devops/team-settings.ts'
export type * from './azure-devops/work-items.ts'
