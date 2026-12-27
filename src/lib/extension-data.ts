import { AzureDevOpsError } from './azure-devops.ts'

// A document in the extension's own storage in Azure DevOps. `__etag` is its version:
// Azure DevOps refuses a write that names another version than the one it has.
export interface HostDocument {
  id: string
  __etag?: number
  [key: string]: unknown
}

// The extension's documents, shared by everyone in the organization who has it (D100).
export interface HostDocuments {
  // Undefined when there is no such document.
  get(collection: string, id: string): Promise<HostDocument | undefined>
  create(collection: string, document: HostDocument): Promise<HostDocument>
  // Replaces the whole document.
  set(collection: string, document: HostDocument): Promise<HostDocument>
}

// The part of Azure DevOps' extension data service the app uses.
export interface HostDataService {
  getExtensionDataManager(extensionId: string, accessToken: string): Promise<HostDataManager>
}

export interface HostDataManager {
  getDocument(collection: string, id: string): Promise<HostDocument>
  createDocument(collection: string, document: HostDocument): Promise<HostDocument>
  setDocument(collection: string, document: HostDocument): Promise<HostDocument>
}

interface HostError {
  status?: unknown
  message?: unknown
  name?: unknown
  typeKey?: unknown
  serverError?: { typeKey?: unknown; message?: unknown } | null
}

// A failure crosses from Azure DevOps' page as a plain object, not as an Error.
const hostError = (error: unknown): HostError => (typeof error === 'object' && error !== null ? error : { message: error })

// A team's first visit finds no document, and the extension's first use no collection either.
function isMissing(error: unknown) {
  const { status, name, typeKey, message, serverError } = hostError(error)
  return status === 404 || [name, typeKey, serverError?.typeKey, message].some((text) => /Document(Collection)?DoesNotExist/.test(String(text)))
}

function toError(error: unknown) {
  const { status, message, serverError } = hostError(error)
  const reason = [serverError?.message, message].find((text): text is string => typeof text === 'string' && text !== '')
  return new AzureDevOpsError(typeof status === 'number' ? status : 0, reason ?? 'Azure DevOps gave no reason')
}

// Asks for the manager on every call, because it keeps the token it was made with and tokens expire.
export function hostDocuments(manager: () => Promise<HostDataManager>): HostDocuments {
  async function run<T>(call: (data: HostDataManager) => Promise<T>) {
    try {
      return await call(await manager())
    } catch (error) {
      throw toError(error)
    }
  }

  return {
    get: (collection, id) =>
      run(async (data) => {
        try {
          return await data.getDocument(collection, id)
        } catch (error) {
          if (isMissing(error)) return undefined
          throw error
        }
      }),
    create: (collection, document) => run((data) => data.createDocument(collection, document)),
    set: (collection, document) => run((data) => data.setDocument(collection, document)),
  }
}
