import { describe, expect, it } from 'vitest'
import { dim, measured, SOURCE_RANK } from './dim'

describe('dim', () => {
  it('typed values are final and confirmed', () => {
    expect(dim(3200, 'typed')).toEqual({ value: 3200, source: 'typed', confidence: 1, toleranceMm: 5, confirmed: true })
  })

  it('laser values are final and confirmed', () => {
    const d = dim(3200, 'laser')
    expect(d.confirmed).toBe(true)
    expect(d.confidence).toBe(1)
  })

  it('sketch values carry no confidence and a wide tolerance', () => {
    const d = dim(4000, 'sketch')
    expect(d.confidence).toBe(0)
    expect(d.confirmed).toBe(false)
    expect(d.toleranceMm).toBeGreaterThanOrEqual(1000)
  })

  it('ranks sources from least to most trusted', () => {
    expect(SOURCE_RANK.sketch).toBeLessThan(SOURCE_RANK.photo)
    expect(SOURCE_RANK.photo).toBeLessThan(SOURCE_RANK.lidar)
    expect(SOURCE_RANK.lidar).toBeLessThan(SOURCE_RANK.file)
    expect(SOURCE_RANK.file).toBeLessThan(SOURCE_RANK.typed)
  })

  it('measured() returns a new confirmed dim and leaves the old one alone', () => {
    const before = dim(4000, 'sketch')
    const after = measured(before, 4120)
    expect(after).toEqual({ value: 4120, source: 'typed', confidence: 1, toleranceMm: 5, confirmed: true })
    expect(before.value).toBe(4000)
  })
})
