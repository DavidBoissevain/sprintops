import { describe, expect, it, vi } from 'vitest'
import { dayOf } from '../../../../lib/sprint-dates.ts'
import { burndownKey, loadSnapshots, type BurndownClient } from '../../../../pages/taskboard/burndown/burndown-api.ts'

const fakeClient = (burndownSnapshots: BurndownClient['burndownSnapshots']): BurndownClient => ({ teamKey: ['Fabrikam', 'Data team'], burndownSnapshots })

describe('loadSnapshots', () => {
  it('turns the days Analytics gives into days, and an empty sum into 0', async () => {
    const burndownSnapshots = vi.fn(async () => ({ value: [{ DateSK: 20261214, Remaining: 40 }, { DateSK: 20261215, Remaining: null }] }))
    const snapshots = await loadSnapshots(fakeClient(burndownSnapshots), 'Fabrikam\\Sprint 18', ['Task', 'Bug'])
    expect(burndownSnapshots).toHaveBeenCalledWith('Fabrikam\\Sprint 18', ['Task', 'Bug'])
    expect(snapshots).toEqual([
      { day: dayOf('2026-12-14T00:00:00Z'), remaining: 40 },
      { day: dayOf('2026-12-15T00:00:00Z'), remaining: 0 },
    ])
  })

  it('reads again after a reset connection', async () => {
    const burndownSnapshots = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ value: [] })
    await expect(loadSnapshots(fakeClient(burndownSnapshots), 'Fabrikam\\Sprint 18', ['Task'])).resolves.toEqual([])
    expect(burndownSnapshots).toHaveBeenCalledTimes(2)
  })
})

describe('burndownKey', () => {
  it('is per team, with the sprint last', () => {
    expect(burndownKey(fakeClient(vi.fn()), 'sprint-id')).toEqual(['burndown', 'Fabrikam', 'Data team', 'sprint-id'])
  })
})
