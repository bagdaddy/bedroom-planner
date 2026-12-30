// Walls that cross each other without a corner where they meet: a plan error, as rooms cannot be
// derived across them.
import type { Floor } from '../model/schema'

type P = { readonly x: number; readonly y: number }

const cross = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** Lengths below this (mm²-scaled cross products) count as touching, not crossing. */
const EPS = 1e-6

/** Whether segments ab and cd cross at a point strictly inside both. */
export function segmentsCross(a: P, b: P, c: P, d: P): boolean {
  const d1 = cross(c, d, a)
  const d2 = cross(c, d, b)
  const d3 = cross(a, b, c)
  const d4 = cross(a, b, d)
  const scale = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(d.x - c.x, d.y - c.y)) * EPS
  return ((d1 > scale && d2 < -scale) || (d1 < -scale && d2 > scale)) && ((d3 > scale && d4 < -scale) || (d3 < -scale && d4 > scale))
}

/** Pairs of wall ids that cross without sharing a corner. */
export function crossingWalls(floor: Floor): [string, string][] {
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const segs = floor.walls.flatMap((w) => {
    const a = pos.get(w.from)
    const b = pos.get(w.to)
    return a && b ? [{ w, a, b }] : []
  })
  const out: [string, string][] = []
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i]!
      const t = segs[j]!
      const shared = [s.w.from, s.w.to].some((c) => c === t.w.from || c === t.w.to)
      if (!shared && segmentsCross(s.a, s.b, t.a, t.b)) out.push([s.w.id, t.w.id])
    }
  }
  return out
}
