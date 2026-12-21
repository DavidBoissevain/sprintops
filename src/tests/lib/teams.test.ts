// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  groupByProject,
  isUsableName,
  loadLastTeams,
  loadSelectedTeam,
  loadTeams,
  saveLastTeam,
  saveSelectedTeam,
  teamInitials,
  type TeamsClient,
} from '../../lib/teams.ts'

vi.mock('../../config.ts', () => ({
  connection: { organization: 'contoso', project: 'Default project', team: 'Default team' },
}))

describe('teamInitials', () => {
  it.each([
    ['Team Asset Data', 'AD'],
    ['team asset data', 'AD'],
    ['Asset Data', 'AD'],
    ['Platform Data Services', 'PD'],
    ['Team', 'T'],
    ['Operations', 'O'],
    ['data-platform_team', 'DP'],
    ['Guests (Reader)', 'GR'],
    ['QAvdT - Monitoring', 'QM'],
    ['(Reader)', 'R'],
  ])('gives %s as %s', (name, initials) => {
    expect(teamInitials(name)).toBe(initials)
  })
})

describe('loadTeams', () => {
  const client: TeamsClient = {
    projects: async () => ({
      value: [
        { id: 'p2', name: 'beta' },
        { id: 'p1', name: 'Alpha' },
        { id: 'p3', name: 'Empty' },
      ],
    }),
    projectTeams: async (projectId) => ({
      value: {
        p1: [
          { id: 't2', name: 'Zeta team' },
          { id: 't1', name: 'alpha team' },
        ],
        p2: [{ id: 't3', name: 'Beta team' }],
        p3: [],
      }[projectId]!,
    }),
  }

  it('lists every team, sorted by project and then team, ignoring case', async () => {
    expect(await loadTeams(client)).toEqual([
      { project: 'Alpha', team: 'alpha team' },
      { project: 'Alpha', team: 'Zeta team' },
      { project: 'beta', team: 'Beta team' },
    ])
  })

  it('repeats a read after a reset connection', async () => {
    const projectTeams = vi
      .fn<TeamsClient['projectTeams']>()
      .mockRejectedValueOnce(new TypeError('reset'))
      .mockResolvedValue({ value: [{ id: 't', name: 'Team' }] })
    const teams = await loadTeams({ projects: async () => ({ value: [{ id: 'p', name: 'Project' }] }), projectTeams })

    expect(teams).toEqual([{ project: 'Project', team: 'Team' }])
    expect(projectTeams).toHaveBeenCalledTimes(2)
  })
})

describe('isUsableName', () => {
  it.each(['Fabrikam', 'Team .NET', '...', '.hidden', 'a..b'])('accepts %j', (name) => {
    expect(isUsableName(name)).toBe(true)
  })

  it.each(['', '.', '..'])('rejects %j, which would lead a URL out of the team', (name) => {
    expect(isUsableName(name)).toBe(false)
  })
})

describe('groupByProject', () => {
  it('keeps the order and groups teams under their project', () => {
    expect(
      groupByProject([
        { project: 'A', team: '1' },
        { project: 'A', team: '2' },
        { project: 'B', team: '3' },
      ]),
    ).toEqual([
      { project: 'A', teams: [{ project: 'A', team: '1' }, { project: 'A', team: '2' }] },
      { project: 'B', teams: [{ project: 'B', team: '3' }] },
    ])
  })
})

describe('the selected team', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('starts with the team in the config', () => {
    expect(loadSelectedTeam()).toEqual({ project: 'Default project', team: 'Default team' })
  })

  it('remembers a chosen team', () => {
    saveSelectedTeam({ project: 'Other project', team: 'Other team' })
    expect(loadSelectedTeam()).toEqual({ project: 'Other project', team: 'Other team' })
  })

  it.each([
    ['unreadable JSON', '{not json'],
    ['a missing team', '{"project":"P"}'],
    ['an empty team', '{"project":"P","team":""}'],
    ['a project that climbs out', '{"project":"..","team":"T"}'],
    ['a team that climbs out', '{"project":"P","team":"."}'],
    ['a number', '42'],
  ])('falls back to the config for %s', (_name, saved) => {
    localStorage.setItem('sprintops.team', saved)
    expect(loadSelectedTeam()).toEqual({ project: 'Default project', team: 'Default team' })
  })
})

describe('the last team per project', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('starts empty', () => {
    expect(loadLastTeams()).toEqual({})
  })

  it('remembers one team per project, the latest winning', () => {
    saveLastTeam({ project: 'A', team: 'One' })
    saveLastTeam({ project: 'B', team: 'Two' })
    saveLastTeam({ project: 'A', team: 'Three' })
    expect(loadLastTeams()).toEqual({ A: 'Three', B: 'Two' })
  })

  it.each([
    ['unreadable JSON', '{not json'],
    ['an array', '["A"]'],
    ['a number', '42'],
  ])('ignores %s', (_name, saved) => {
    localStorage.setItem('sprintops.project-teams', saved)
    expect(loadLastTeams()).toEqual({})
  })

  it('drops entries that are not team names', () => {
    localStorage.setItem('sprintops.project-teams', '{"A":"One","B":3,"C":""}')
    expect(loadLastTeams()).toEqual({ A: 'One' })
  })
})
