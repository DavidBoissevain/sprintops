import { describe, expect, it, vi } from 'vitest'
import { cleanHash, getSession, pickStartTeam, startSession } from '../../lib/host.ts'
import { PatTokenProvider } from '../../lib/token-provider.ts'

vi.mock('../../config.ts', () => ({
  connection: { organization: 'contoso', project: 'Default project', team: 'Default team' },
}))

describe('cleanHash', () => {
  it.each([
    ['#/Fabrikam/Web/backlog', '/Fabrikam/Web/backlog'],
    ['/Fabrikam/Web/taskboard/list', '/Fabrikam/Web/taskboard/list'],
    ['Fabrikam/Web/plan', '/Fabrikam/Web/plan'],
    ['#/Fabrikam/Web/taskboard?sprint=1', '/Fabrikam/Web/taskboard?sprint=1'],
    ['#', ''],
    ['', ''],
    ['/', ''],
    ['#/', ''],
  ])('gives %j as %j', (hash, path) => {
    expect(cleanHash(hash)).toBe(path)
  })
})

describe('pickStartTeam', () => {
  const host = { project: 'Fabrikam', team: 'Fabrikam Team' }

  it('keeps the team chosen last when it is in the project Azure DevOps opened', () => {
    expect(pickStartTeam(host, { project: 'Fabrikam', team: 'Web' })).toEqual({ project: 'Fabrikam', team: 'Web' })
  })

  it('compares the project regardless of case', () => {
    expect(pickStartTeam(host, { project: 'fabrikam', team: 'Web' })).toEqual({ project: 'fabrikam', team: 'Web' })
  })

  it('uses the team Azure DevOps gives when the team chosen last is in another project', () => {
    expect(pickStartTeam(host, { project: 'Contoso', team: 'Mobile' })).toEqual({ project: 'Fabrikam', team: 'Fabrikam Team' })
  })

  it('keeps the team chosen last when Azure DevOps gives no team', () => {
    expect(pickStartTeam({ project: 'Fabrikam', team: '' }, { project: 'Contoso', team: 'Mobile' })).toEqual({ project: 'Contoso', team: 'Mobile' })
  })
})

describe('startSession', () => {
  it('signs in with a PAT and the configured team outside Azure DevOps', async () => {
    expect(await startSession()).toBe('')

    const session = getSession()
    expect(session.pat).toBeInstanceOf(PatTokenProvider)
    expect(session.tokens).toBe(session.pat)
    expect(session.navigation).toBeUndefined()
    expect(session.connection).toEqual({ organization: 'contoso', project: 'Default project', team: 'Default team' })
  })
})
