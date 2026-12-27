import { connection as configured, type Connection } from '../config.ts'
import { hostDocuments, type HostDataService, type HostDocuments } from './extension-data.ts'
import type { TeamRef } from './teams.ts'
import { followHostTheme } from './theme.ts'
import { ExtensionTokenProvider, PatTokenProvider, type TokenProvider } from './token-provider.ts'

// Where the app runs (D84). The extension build runs inside Azure DevOps, which
// gives the organization, project, team and a token. Every other build signs in
// with a PAT and starts from src/config.ts.
export const isExtensionBuild = import.meta.env.MODE === 'extension'

// The part of Azure DevOps' host navigation service the app uses: the hash in
// the Azure DevOps address, so a link or a reload opens the same page.
export interface HostNavigation {
  getHash(): Promise<string>
  replaceHash(hash: string): void
}

// The part of Azure DevOps' host page layout service the app uses: full screen,
// which hides Azure DevOps' own top bar and left navigation (D85).
export interface HostPageLayout {
  getFullScreenMode(): Promise<boolean>
  setFullScreenMode(fullScreenMode: boolean): void
}

export interface Session {
  connection: Connection
  tokens: TokenProvider
  // Only outside Azure DevOps, where you sign in and out with a PAT.
  pat?: PatTokenProvider
  // Only inside Azure DevOps.
  navigation?: HostNavigation
  // Only inside Azure DevOps. Asked for on first use, so opening never waits on it.
  pageLayout?: () => Promise<HostPageLayout>
  // Only inside Azure DevOps: the extension's own storage, shared with the organization (D100).
  documents?: HostDocuments
}

const handshakeTimeout = 15_000
const hostNavigationService = 'ms.vss-features.host-navigation-service'
const hostPageLayoutService = 'ms.vss-features.host-page-layout-service'
const extensionDataService = 'ms.vss-features.extension-data-service'

let session: Session | undefined

// The extension build never uses src/config.ts. Leaving it out of the bundle keeps
// our organization's name out of the package on the Marketplace.
const noConnection: Connection = { organization: '', project: '', team: '' }

function standaloneSession(): Session {
  const pat = new PatTokenProvider()
  return { connection: isExtensionBuild ? noConnection : configured, tokens: pat, pat }
}

// Set once before the first render; until then, and in tests, the standalone session.
export function getSession() {
  session ??= standaloneSession()
  return session
}

// Connects to Azure DevOps in the extension build. Returns the page to open,
// taken from the Azure DevOps address, or '' for the start page.
export async function startSession(): Promise<string> {
  if (!isExtensionBuild) {
    session = standaloneSession()
    return ''
  }

  const SDK = await import('azure-devops-extension-sdk')
  // applyTheme would add a <style> tag, which the CSP's style-src 'self' blocks.
  // The app follows Azure DevOps' light or dark theme itself (D86).
  await Promise.race([
    SDK.init({ applyTheme: false }),
    new Promise((_resolve, reject) => setTimeout(() => reject(new Error('No answer from Azure DevOps')), handshakeTimeout)),
  ])

  followHostTheme(SDK.getPageContext()?.globalization?.theme)

  const web = SDK.getWebContext()
  const team = SDK.getTeamContext()
  const navigation = await SDK.getService<HostNavigation>(hostNavigationService)
  session = {
    connection: { organization: SDK.getHost().name, project: web.project.name, team: team?.name ?? '' },
    tokens: new ExtensionTokenProvider(() => SDK.getAccessToken()),
    navigation,
    pageLayout: () => SDK.getService<HostPageLayout>(hostPageLayoutService),
    documents: hostDocuments(async () => {
      const service = await SDK.getService<HostDataService>(extensionDataService)
      return service.getExtensionDataManager(SDK.getExtensionContext().id, await SDK.getAccessToken())
    }),
  }
  return cleanHash(await navigation.getHash())
}

// The host's hash as a path for the router: '#/Fabrikam/Web/backlog' and
// 'Fabrikam/Web/backlog' both give '/Fabrikam/Web/backlog'.
export function cleanHash(hash: string) {
  const path = hash.replace(/^#/, '').trim()
  if (!path || path === '/') return ''
  return path.startsWith('/') ? path : `/${path}`
}

// Opening SprintWorks from a project lands in that project: on the team chosen
// last if it is in that project, otherwise on the team Azure DevOps gives.
export function pickStartTeam(host: { project: string; team: string }, saved: TeamRef): TeamRef {
  const sameProject = saved.project.localeCompare(host.project, undefined, { sensitivity: 'base' }) === 0
  if (sameProject || !host.project || !host.team) return saved
  return { project: host.project, team: host.team }
}
