// @vitest-environment jsdom
// Without a DOM, the router acts as a server and redirects an address it would clean up.
import { createMemoryHistory } from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../router.tsx'

vi.mock('../App.tsx', () => ({ default: () => null }))

async function open(address: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [address] }))
  await router.load()
  return router
}

const searchOf = (router: Awaited<ReturnType<typeof open>>) => router.state.matches.at(-1)?.search

describe('the sprint in the taskboard address', () => {
  it.each(['taskboard', 'taskboard/list', 'taskboard/capacity', 'taskboard/burndown'])('is read on /%s', async (path) => {
    expect(searchOf(await open(`/Fabrikam/Web/${path}?sprint=Sprint+12`))).toEqual({ sprint: 'Sprint 12' })
  })

  it('is read as text when it is a number', async () => {
    expect(searchOf(await open('/Fabrikam/Web/taskboard?sprint=12'))).toEqual({ sprint: '12' })
  })

  it.each(['', '?sprint=', '?sprint={"a":1}'])('is left out for %j', async (search) => {
    expect(searchOf(await open(`/Fabrikam/Web/taskboard${search}`))).toEqual({})
  })

  it.each(['Sprint 12', '27_10_IP', '12', 'true', 'Q1/Q2 & 100% #3 + été'])('reads %j back as it was written', async (sprint) => {
    const router = await open('/Fabrikam/Web/taskboard')
    const { href } = router.buildLocation({ to: '/$project/$team/taskboard', params: { project: 'Fabrikam', team: 'Web' }, search: { sprint } })
    expect(searchOf(await open(href))).toEqual({ sprint })
  })

  it('is written readably, and not at all without a sprint', async () => {
    const router = await open('/Fabrikam/Web/taskboard')
    const to = '/$project/$team/taskboard/list'
    const params = { project: 'Fabrikam', team: 'Web' }
    expect(router.buildLocation({ to, params, search: { sprint: 'Sprint 12' } }).href).toBe('/Fabrikam/Web/taskboard/list?sprint=Sprint+12')
    expect(router.buildLocation({ to, params, search: { sprint: undefined } }).href).toBe('/Fabrikam/Web/taskboard/list')
  })
})
