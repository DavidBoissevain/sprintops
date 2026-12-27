import { describe, expect, it, vi } from 'vitest'
import { AzureDevOpsError } from '../../lib/azure-devops.ts'
import { hostDocuments, type HostDataManager } from '../../lib/extension-data.ts'

const manager = (overrides: Partial<HostDataManager> = {}): HostDataManager => ({
  getDocument: async (_collection, id) => ({ id }),
  createDocument: async (_collection, document) => document,
  setDocument: async (_collection, document) => document,
  ...overrides,
})
const failing = (error: unknown) => hostDocuments(async () => manager({ getDocument: () => Promise.reject(error) }))

describe('hostDocuments', () => {
  // Azure DevOps' page sends errors as plain objects.
  it.each([
    { status: 404, message: 'Not found' },
    { message: 'No such document', serverError: { typeKey: 'DocumentDoesNotExistException' } },
    { typeKey: 'DocumentCollectionDoesNotExistException' },
  ])('gives undefined for a document that does not exist: %j', async (error) => {
    expect(await failing(error).get('plans', 'a')).toBeUndefined()
  })

  it.each([
    [{ status: 401, message: 'Unauthorized' }, 401, 'Unauthorized'],
    [{ status: 500, message: 'Failed', serverError: { message: 'TF1: broken' } }, 500, 'TF1: broken'],
    ['No answer', 0, 'No answer'],
    [undefined, 0, 'Azure DevOps gave no reason'],
  ])('never takes another failure for a missing document: %j', async (error, status, message) => {
    const failure = await failing(error).get('plans', 'a').catch((reason: unknown) => reason)
    expect(failure).toBeInstanceOf(AzureDevOpsError)
    expect(failure).toMatchObject({ status, message })
  })

  it('reports a refused write', async () => {
    const documents = hostDocuments(async () => manager({ setDocument: () => Promise.reject({ status: 409, message: 'Changed' }) }))
    await expect(documents.set('plans', { id: 'a' })).rejects.toMatchObject({ status: 409, message: 'Changed' })
  })

  it('asks for a manager on every call, so a renewed token is used', async () => {
    const connect = vi.fn(async () => manager())
    const documents = hostDocuments(connect)
    await documents.get('plans', 'a')
    await documents.set('plans', { id: 'a' })
    expect(connect).toHaveBeenCalledTimes(2)
  })
})
