import { describe, expect, it } from 'vitest'
import { clampZoom, scrollAfterZoom, stepZoom, wheelZoom, zoomLevels } from '../../../pages/plan/plan-zoom.ts'

const min = zoomLevels[0]
const max = zoomLevels[zoomLevels.length - 1]

describe('stepZoom', () => {
  it('goes to the next level, also from between two levels', () => {
    expect(stepZoom(1, 'in')).toBe(1.25)
    expect(stepZoom(1, 'out')).toBe(0.75)
    expect(stepZoom(0.9, 'in')).toBe(1)
    expect(stepZoom(0.9, 'out')).toBe(0.75)
  })

  it('skips a level it is as good as on', () => {
    expect(stepZoom(0.9999, 'in')).toBe(1.25)
    expect(stepZoom(1.0001, 'out')).toBe(0.75)
  })

  it('has nowhere to go at the ends', () => {
    expect(stepZoom(max, 'in')).toBeUndefined()
    expect(stepZoom(min, 'out')).toBeUndefined()
  })
})

describe('wheelZoom', () => {
  it('zooms in scrolling up and out scrolling down, by the same amount', () => {
    expect(wheelZoom(1, -20)).toBeGreaterThan(1)
    expect(wheelZoom(1, 20)).toBeLessThan(1)
    expect(wheelZoom(wheelZoom(1, -20), 20)).toBeCloseTo(1)
  })

  it('caps one large step', () => {
    expect(wheelZoom(1, 1000)).toBe(wheelZoom(1, 100))
  })

  it('counts a line as more than a pixel', () => {
    expect(wheelZoom(1, 1, 1)).toBe(wheelZoom(1, 16, 0))
  })

  it('stays between the limits', () => {
    expect(wheelZoom(max, -100)).toBe(max)
    expect(wheelZoom(min, 100)).toBe(min)
    expect(clampZoom(10)).toBe(max)
  })
})

describe('scrollAfterZoom', () => {
  it('keeps the point at the offset in place', () => {
    // 500 pixels in is sprint 5 at 100 pixels each, and 1000 pixels in at 200 each.
    expect(scrollAfterZoom(300, 200, 100, 200)).toBe(800)
    expect(scrollAfterZoom(800, 200, 200, 100)).toBe(300)
  })
})
