import { describe, expect, it } from 'vitest'
import { triangulate } from './triangulate'

const area = (pts: { x: number; y: number }[]) => Math.abs(pts.reduce((t, p, i) => t + p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y, 0)) / 2

describe('triangulate', () => {
  for (const [name, poly] of [
    ['square', [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]],
    ['clockwise L', [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 5, y: 10 }, { x: 5, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 0 }]],
    ['with a collinear point', [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]],
  ] as const) {
    it(`covers the ${name} exactly`, () => {
      const pts = poly.map((p) => ({ ...p }))
      const tris = triangulate(pts)
      expect(tris.reduce((s, t) => s + area(t.map((i) => pts[i]!)), 0)).toBeCloseTo(area(pts), 9)
    })
  }
})
