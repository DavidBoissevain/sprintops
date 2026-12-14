import { describe, expect, it, vi } from 'vitest'
import { arrangeProjects, loadHome, teamToOpen, type HomeClient, type HomeProject } from '../../../pages/home/home-api.ts'

const project = (name: string, myTeams: string[] = [], description = ''): HomeProject => ({ id: name, name, description, myTeams })

describe('loadHome', () => {
  it('asks each project for your teams only, and sorts them', async () => {
    const projectTeams = vi.fn<HomeClient['projectTeams']>(async (projectId) => ({
      value: projectId === 'p1' ? [{ id: 't2', name: 'zeta' }, { id: 't1', name: 'Alpha' }] : [],
    }))
    const client: HomeClient = {
      projects: async () => ({ value: [{ id: 'p1', name: 'One', description: ' Ours \n' }, { id: 'p2', name: 'Two' }] }),
      projectTeams,
    }

    expect(await loadHome(client)).toEqual([
      { id: 'p1', name: 'One', description: 'Ours', myTeams: ['Alpha', 'zeta'] },
      { id: 'p2', name: 'Two', description: '', myTeams: [] },
    ])
    expect(projectTeams).toHaveBeenCalledWith('p1', { mine: true })
  })

  it('repeats a read after a reset connection', async () => {
    const projectTeams = vi
      .fn<HomeClient['projectTeams']>()
      .mockRejectedValueOnce(new TypeError('reset'))
      .mockResolvedValue({ value: [{ id: 't', name: 'Team' }] })
    const home = await loadHome({ projects: async () => ({ value: [{ id: 'p', name: 'Project' }] }), projectTeams })

    expect(home[0].myTeams).toEqual(['Team'])
    expect(projectTeams).toHaveBeenCalledTimes(2)
  })
})

describe('arrangeProjects', () => {
  const projects = [project('beta'), project('Zulu', ['Z team']), project('alpha', ['A team']), project('Gamma')]

  it('puts the projects you are in a team of first, each group A–Z ignoring case', () => {
    const { mine, others } = arrangeProjects(projects)
    expect(mine.map((p) => p.name)).toEqual(['alpha', 'Zulu'])
    expect(others.map((p) => p.name)).toEqual(['beta', 'Gamma'])
  })

  it('filters both groups by name, ignoring case and surrounding spaces', () => {
    const { mine, others } = arrangeProjects(projects, '  A ')
    expect(mine.map((p) => p.name)).toEqual(['alpha'])
    expect(others.map((p) => p.name)).toEqual(['beta', 'Gamma'])
  })

  it('counts a project you have opened here as yours, even without a team', () => {
    const { mine, others } = arrangeProjects(projects, '', { Gamma: 'G team' })
    expect(mine.map((p) => p.name)).toEqual(['alpha', 'Gamma', 'Zulu'])
    expect(others.map((p) => p.name)).toEqual(['beta'])
  })

  it('gives empty groups when nothing matches', () => {
    expect(arrangeProjects(projects, 'nothing')).toEqual({ mine: [], others: [] })
  })
})

describe('teamToOpen', () => {
  const mine = project('Fabrikam', ['Alpha', 'Beta'])

  it('opens the team you last used there', () => {
    expect(teamToOpen(mine, { Fabrikam: 'Beta' })).toEqual({ project: 'Fabrikam', team: 'Beta' })
  })

  it('opens your first team when you have left the last used one', () => {
    expect(teamToOpen(mine, { Fabrikam: 'Gone' })).toEqual({ project: 'Fabrikam', team: 'Alpha' })
  })

  it('opens your first team when nothing is remembered', () => {
    expect(teamToOpen(mine, {}, 'Default')).toEqual({ project: 'Fabrikam', team: 'Alpha' })
  })

  it('opens the default team in a project where you are in no team, even if you used another there', () => {
    expect(teamToOpen(project('Other'), { Other: 'Some team' }, 'Other Team')).toEqual({ project: 'Other', team: 'Other Team' })
  })

  it('gives nothing without your teams or a default team', () => {
    expect(teamToOpen(project('Other'), {})).toBeUndefined()
  })
})
