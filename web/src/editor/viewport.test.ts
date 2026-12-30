import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEW, fitView, pan, toScreen, toWorld, zoomAt } from './viewport'

describe('viewport', () => {
  it('screen and world round-trip', () => {
    const p = { x: 1234, y: -567 }
    const back = toWorld(DEFAULT_VIEW, toScreen(DEFAULT_VIEW, p))
    expect(back.x).toBeCloseTo(p.x)
    expect(back.y).toBeCloseTo(p.y)
  })

  it('zoom keeps the point under the cursor', () => {
    const at = { x: 300, y: 200 }
    const before = toWorld(DEFAULT_VIEW, at)
    const after = toWorld(zoomAt(DEFAULT_VIEW, 2, at), at)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('zoom is clamped', () => {
    expect(zoomAt(DEFAULT_VIEW, 1e6, { x: 0, y: 0 }).scale).toBe(2)
  })

  it('pan moves by screen pixels', () => {
    expect(pan(DEFAULT_VIEW, 10, -5)).toEqual({ ...DEFAULT_VIEW, tx: 90, ty: 75 })
  })

  it('fitView centres the box', () => {
    const v = fitView({ minX: 0, minY: 0, maxX: 4000, maxY: 3000 }, 1000, 800)
    const c = toScreen(v, { x: 2000, y: 1500 })
    expect(c.x).toBeCloseTo(500)
    expect(c.y).toBeCloseTo(400)
  })
})
