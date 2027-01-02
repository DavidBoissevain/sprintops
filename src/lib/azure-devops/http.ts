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

function errorDetail(text: string) {
  try {
    const body = JSON.parse(text) as { message?: unknown }
    return typeof body.message === 'string' ? body.message : undefined
  } catch {
    return undefined
  }
}

const httpError = (status: number, text: string) => new AzureDevOpsError(status, `Azure DevOps returned HTTP ${status}`, errorDetail(text))

export interface UploadOptions {
  // How much has been sent, from 0 to 1.
  onProgress?: (part: number) => void
  signal?: AbortSignal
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

  // The only place a request gets the token.
  async function authorize(url: string): Promise<Record<string, string>> {
    if (!isOrganizationUrl(url, connection.organization)) {
      throw new AzureDevOpsError(403, 'Not an Azure DevOps address in this organization')
    }
    const authorization = await tokens.getAuthorization()
    if (!authorization) throw new AzureDevOpsError(401, 'No personal access token')
    return {
      Authorization: authorization,
      // Without this, a bad token redirects to sign-in and looks like a network failure.
      'X-TFS-FedAuthRedirect': 'Suppress',
    }
  }

  async function send(url: string, init: RequestInit = {}) {
    const headers = await authorize(url)
    const response = await fetch(url, { ...init, credentials: 'omit', headers: { ...headers, ...init.headers } })
    if (!response.ok) throw httpError(response.status, await response.text().catch(() => ''))
    return response
  }

  // Posts a file with XMLHttpRequest, because fetch can't tell how much has been sent.
  // Fails as `send` does: a broken connection is a TypeError, and a cancelled upload an AbortError.
  async function upload<T>(url: string, file: Blob, { onProgress, signal }: UploadOptions = {}): Promise<T> {
    const headers = await authorize(url)
    signal?.throwIfAborted()

    return new Promise<T>((resolve, reject) => {
      const request = new XMLHttpRequest()
      const abort = () => request.abort()
      request.open('POST', url)
      for (const [name, value] of Object.entries({ ...headers, 'Content-Type': 'application/octet-stream' })) request.setRequestHeader(name, value)
      request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
        if (lengthComputable && total > 0) onProgress?.(loaded / total)
      }
      request.onload = () => {
        if (request.status < 200 || request.status > 299) return reject(httpError(request.status, request.responseText))
        try {
          resolve(JSON.parse(request.responseText) as T)
        } catch (error) {
          reject(error)
        }
      }
      request.onerror = () => reject(new TypeError('The connection broke off'))
      request.onabort = () => reject(new DOMException('The upload was cancelled', 'AbortError'))
      request.onloadend = () => signal?.removeEventListener('abort', abort)
      signal?.addEventListener('abort', abort)
      request.send(file)
    })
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
    upload,
    request,
    get,
    post,
    write,
    patch,
  }
}

export type Api = ReturnType<typeof createApi>
