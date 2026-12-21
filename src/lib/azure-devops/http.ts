import type { Connection } from '../../config.ts'
import type { TokenProvider } from '../token-provider.ts'
import { isOrganizationUrl } from './urls.ts'

export const apiVersion = 'api-version=7.1'
export const commentsApiVersion = 'api-version=7.1-preview.4'
export const graphApiVersion = 'api-version=7.1-preview.1'
const readAttempts = 3
const readRetryDelay = 500

export class AzureDevOpsError extends Error {
  readonly status: number
  // The server's own explanation, such as a rule a write broke.
  readonly detail?: string

  constructor(status: number, message: string, detail?: string) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

async function errorDetail(response: Response) {
  try {
    const body = (await response.json()) as { message?: unknown }
    return typeof body.message === 'string' ? body.message : undefined
  } catch {
    return undefined
  }
}

// A reset connection reaches us as a TypeError from fetch. Nothing has been
// written at this point, so unlike a write, a read can be repeated.
export async function retryOnReset<T>(read: () => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read()
    } catch (error) {
      if (!(error instanceof TypeError) || attempt === readAttempts) throw error
      await new Promise((resolve) => setTimeout(resolve, attempt * readRetryDelay))
    }
  }
}

// The base URLs and request helpers every area of the client builds on.
export function createApi(tokens: TokenProvider, connection: Connection) {
  const organization = `https://dev.azure.com/${encodeURIComponent(connection.organization)}`
  const identities = `https://vssps.dev.azure.com/${encodeURIComponent(connection.organization)}`
  const project = `${organization}/${encodeURIComponent(connection.project)}`
  // OData over the project's Analytics, which takes no api-version.
  const analytics = `https://analytics.dev.azure.com/${encodeURIComponent(connection.organization)}/${encodeURIComponent(connection.project)}/_odata/v4.0-preview`
  const teamUrl = (name: string) => `${project}/${encodeURIComponent(name)}`
  const team = teamUrl(connection.team)

  async function send(url: string, init: RequestInit = {}) {
    if (!isOrganizationUrl(url, connection.organization)) {
      throw new AzureDevOpsError(403, 'Not an Azure DevOps address in this organization')
    }
    const authorization = await tokens.getAuthorization()
    if (!authorization) throw new AzureDevOpsError(401, 'No personal access token')

    const response = await fetch(url, {
      ...init,
      credentials: 'omit',
      headers: {
        Authorization: authorization,
        // Without this, a bad token redirects to sign-in and looks like a network failure.
        'X-TFS-FedAuthRedirect': 'Suppress',
        ...init.headers,
      },
    })

    if (!response.ok) {
      throw new AzureDevOpsError(response.status, `Azure DevOps returned HTTP ${response.status}`, await errorDetail(response))
    }
    return response
  }

  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await send(url, init)
    return response.json() as Promise<T>
  }

  const get = <T>(url: string) => request<T>(`${url}?${apiVersion}`)

  const post = <T>(url: string, body: unknown) =>
    request<T>(`${url}?${apiVersion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  const write = <T>(method: 'PATCH' | 'POST' | 'PUT', url: string, body: unknown, contentType: string) =>
    request<T>(`${url}?${apiVersion}`, {
      method,
      headers: { 'Content-Type': contentType },
      body: JSON.stringify(body),
    })

  const patch = <T>(url: string, body: unknown, contentType: string) => write<T>('PATCH', url, body, contentType)

  return {
    connection,
    urls: { organization, identities, analytics, project, team, teamUrl },
    send,
    request,
    get,
    post,
    write,
    patch,
  }
}

export type Api = ReturnType<typeof createApi>
