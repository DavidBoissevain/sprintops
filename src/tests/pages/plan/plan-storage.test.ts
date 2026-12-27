// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { defaultColour } from '../../../pages/plan/plan-colours.ts'
import {
  loadAllocations,
  loadBarLook,
  loadColours,
  loadMilestonePlan,
  loadRows,
  loadShowPercentages,
  loadSnap,
  loadTrayCollapsed,
  loadZoom,
  saveAllocations,
  saveBarLook,
  saveColours,
  saveMilestonePlan,
  saveRows,
  saveShowPercentages,
  saveSnap,
  saveTrayCollapsed,
  saveZoom,
  teamKeyOf,
} from '../../../pages/plan/plan-storage.ts'

const team = teamKeyOf(['Fabrikam', 'Data team'])

afterEach(() => localStorage.clear())

describe('plan storage', () => {
  it('keeps percentages and rows per team', () => {
    saveAllocations(team, { 12: { '2027-01-04': 50 } })
    saveRows(team, { 12: 2 })
    saveAllocations('Other/Team', { 13: { '2027-01-04': 20 } })
    expect(loadAllocations(team)).toEqual({ 12: { '2027-01-04': 50 } })
    expect(loadRows(team)).toEqual({ 12: 2 })
    expect(loadRows('Other/Team')).toEqual({})
  })

  it('skips entries it does not understand', () => {
    localStorage.setItem(
      'sprintops.plan-allocation',
      JSON.stringify({ [team]: { 12: { '2027-01-04': 50 }, 13: { 'Sprint 4': 20 }, abc: { '2027-01-04': 1 }, 14: { '2027-01-04': -5 } } }),
    )
    localStorage.setItem('sprintops.plan-rows', JSON.stringify({ [team]: { 12: 1.5, 13: 3 } }))
    localStorage.setItem('sprintops.plan-colours', JSON.stringify({ 12: 'blue', 13: 'magenta' }))
    expect(loadAllocations(team)).toEqual({ 12: { '2027-01-04': 50 } })
    expect(loadRows(team)).toEqual({ 13: 3 })
    expect(loadColours()).toEqual({ 12: 'blue' })
  })

  it('falls back to empty when storage is unreadable', () => {
    localStorage.setItem('sprintops.plan-rows', '{not json')
    expect(loadRows(team)).toEqual({})
  })

  it('keeps colours for all teams', () => {
    saveColours({ 12: 'red' })
    expect(loadColours()).toEqual({ 12: 'red' })
  })

  it('colours Epics orange and Features purple until one is picked', () => {
    expect(defaultColour('Epic')).toBe('orange')
    expect(defaultColour('Feature')).toBe('purple')
  })

  it('keeps the milestone plan per team, and "none" apart from not picked', () => {
    expect(loadMilestonePlan(team)).toBeUndefined()
    saveMilestonePlan(team, 'plan-1')
    expect(loadMilestonePlan(team)).toBe('plan-1')
    saveMilestonePlan(team, null)
    expect(loadMilestonePlan(team)).toBeNull()
  })

  it('snaps to sprints until days are chosen', () => {
    expect(loadSnap()).toBe('sprint')
    saveSnap('day')
    expect(loadSnap()).toBe('day')
  })

  it('keeps the look of the bars, subtle until another is chosen', () => {
    expect(loadBarLook()).toBe('subtle')
    saveBarLook('strong')
    expect(loadBarLook()).toBe('strong')
    for (const saved of ['neon', 'toString']) {
      localStorage.setItem('sprintops.plan-bar-look', saved)
      expect(loadBarLook()).toBe('subtle')
    }
  })

  it('shows percentages until they are hidden', () => {
    expect(loadShowPercentages()).toBe(true)
    saveShowPercentages(false)
    expect(loadShowPercentages()).toBe(false)
    saveShowPercentages(true)
    expect(loadShowPercentages()).toBe(true)
    localStorage.setItem('sprintops.plan-percentages', 'maybe')
    expect(loadShowPercentages()).toBe(true)
  })

  it('keeps the tray open until it is collapsed', () => {
    expect(loadTrayCollapsed()).toBe(false)
    saveTrayCollapsed(true)
    expect(loadTrayCollapsed()).toBe(true)
    saveTrayCollapsed(false)
    expect(loadTrayCollapsed()).toBe(false)
  })

  it('keeps the zoom, at the normal width until it is changed', () => {
    expect(loadZoom()).toBe(1)
    saveZoom(0.62)
    expect(loadZoom()).toBe(0.62)
  })

  it('does not trust a saved zoom', () => {
    saveZoom(40)
    expect(loadZoom()).toBe(2)
    for (const saved of ['wide', '"1.5"', 'null']) {
      localStorage.setItem('sprintops.plan-zoom', saved)
      expect(loadZoom()).toBe(1)
    }
  })
})
