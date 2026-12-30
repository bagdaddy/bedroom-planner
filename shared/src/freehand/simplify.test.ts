// W1-4: a hand-drawn stroke becomes a few straight segments.
import { describe, expect, it } from 'vitest'
import { simplifyStroke } from './simplify'

type P = { x: number; y: number }

/** Points along a polyline every `step` mm, with a deterministic wobble of up to `wobble` mm. */
function drawn(vertices: P[], step = 50, wobble = 60): P[] {
  const out: P[] = []
  let k = 0
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i]!
    const b = vertices[i + 1]!
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step))
    for (let j = 0; j < n; j++) {
      const t = j / n
      const w = Math.sin(k++ * 1.7) * wobble
      out.push({ x: a.x + (b.x - a.x) * t + w * 0.5, y: a.y + (b.y - a.y) * t + w * 0.5 })
    }
  }
  out.push(vertices[vertices.length - 1]!)
  return out
}

const near = (p: P, q: P, mm: number) => Math.hypot(p.x - q.x, p.y - q.y) <= mm

describe('simplifyStroke', () => {
  it('a roughly drawn rectangle becomes four corners, closed', () => {
    const rect = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 150, y: 120 }]
    const s = simplifyStroke(drawn(rect))
    expect(s.closed).toBe(true)
    expect(s.points).toHaveLength(4)
    for (const corner of rect.slice(0, 4)) expect(s.points.some((p) => near(p, corner, 250))).toBe(true)
  })

  it('an L-shape becomes six corners', () => {
    const L = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }, { x: 3000, y: 5000 }, { x: 0, y: 5000 }, { x: 0, y: 100 }]
    const s = simplifyStroke(drawn(L))
    expect(s.closed).toBe(true)
    expect(s.points).toHaveLength(6)
  })

  it('an open stroke stays open with its two ends', () => {
    const s = simplifyStroke(drawn([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }]))
    expect(s.closed).toBe(false)
    expect(s.points).toHaveLength(3)
    expect(near(s.points[0]!, { x: 0, y: 0 }, 1)).toBe(true)
  })

  it('a wobbly straight line is one segment', () => {
    const s = simplifyStroke(drawn([{ x: 0, y: 0 }, { x: 5000, y: 0 }], 50, 80))
    expect(s.points).toHaveLength(2)
    expect(s.closed).toBe(false)
  })

  it('a tiny scribble gives nothing', () => {
    expect(simplifyStroke(drawn([{ x: 0, y: 0 }, { x: 40, y: 30 }], 5, 2)).points.length).toBeLessThan(2)
    expect(simplifyStroke([]).points).toEqual([])
  })

  it('does not change its input', () => {
    const pts = Object.freeze(drawn([{ x: 0, y: 0 }, { x: 3000, y: 0 }]).map((p) => Object.freeze(p)))
    expect(() => simplifyStroke(pts)).not.toThrow()
  })
})
