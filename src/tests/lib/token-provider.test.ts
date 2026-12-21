import { describe, expect, it, vi } from 'vitest'
import { ExtensionTokenProvider } from '../../lib/token-provider.ts'

describe('ExtensionTokenProvider', () => {
  it('sends the token Azure DevOps gives as a bearer token', async () => {
    const tokens = new ExtensionTokenProvider(async () => 'host-token')

    expect(await tokens.getAuthorization()).toBe('Bearer host-token')
  })

  it('asks for the token on every call, so a renewed one is used', async () => {
    const getAccessToken = vi.fn<() => Promise<string>>().mockResolvedValueOnce('first').mockResolvedValueOnce('second')
    const tokens = new ExtensionTokenProvider(getAccessToken)

    expect(await tokens.getAuthorization()).toBe('Bearer first')
    expect(await tokens.getAuthorization()).toBe('Bearer second')
    expect(getAccessToken).toHaveBeenCalledTimes(2)
  })

  it('gives no authorization for an empty token', async () => {
    expect(await new ExtensionTokenProvider(async () => '').getAuthorization()).toBeNull()
  })
})
