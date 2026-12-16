import { describe, expect, it } from 'vitest'
import { toMe } from '../../lib/me.ts'

describe('toMe', () => {
  it('reads the id, name and email', () => {
    expect(
      toMe({
        authenticatedUser: {
          id: 'u1',
          providerDisplayName: ' Jansen, Anna ',
          properties: { Account: { $value: 'anna@example.com' } },
        },
      }),
    ).toEqual({ id: 'u1', name: 'Jansen, Anna', email: 'anna@example.com' })
  })

  it('has no email when properties are missing or empty', () => {
    expect(toMe({ authenticatedUser: { id: 'u1', providerDisplayName: 'Anna' } }).email).toBeUndefined()
    expect(
      toMe({ authenticatedUser: { id: 'u1', providerDisplayName: 'Anna', properties: { Account: { $value: ' ' } } } }).email,
    ).toBeUndefined()
  })

  it('falls back to the email, then nothing, for the name', () => {
    expect(toMe({ authenticatedUser: { id: 'u1', properties: { Account: { $value: 'anna@example.com' } } } }).name).toBe(
      'anna@example.com',
    )
    expect(toMe({ authenticatedUser: { id: 'u1' } }).name).toBe('')
  })
})
