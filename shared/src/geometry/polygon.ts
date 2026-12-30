// Polygon helpers: signed area, containment, and offsetting edges by per-edge distances.
import { cross, sub, type Vec } from './vec'

/** Shoelace area: positive when the vertices run counter-clockwise (y up). */
export function signedArea(poly: readonly Vec[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    s += a.x * b.y - b.x * a.y
  }
  return s / 2
}

export function perimeter(poly: readonly Vec[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    s += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return s
}

/** Even-odd ray cast. Points on the boundary may go either way. */
export function pointInPolygon(p: Vec, poly: readonly Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

const PARALLEL_EPS = 1e-9

/**
 * Moves edge i (from poly[i] to poly[i+1]) to its left by distances[i] and joins neighbouring
 * edges at their intersections. For a counter-clockwise polygon, left is inward.
 */
export function offsetEdges(poly: readonly Vec[], distances: readonly number[]): Vec[] {
  const n = poly.length
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n]!
    const d = sub(b, a)
    const l = Math.hypot(d.x, d.y)
    const normal = { x: -d.y / l, y: d.x / l }
    const k = distances[i] ?? 0
    return { p: { x: a.x + normal.x * k, y: a.y + normal.y * k }, dir: d, end: { x: b.x + normal.x * k, y: b.y + normal.y * k } }
  })
  const out: Vec[] = []
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n]!
    const cur = lines[i]!
    const denom = cross(prev.dir, cur.dir)
    if (Math.abs(denom) < PARALLEL_EPS * Math.hypot(prev.dir.x, prev.dir.y) * Math.hypot(cur.dir.x, cur.dir.y)) {
      // Collinear neighbours (a straight corner after a split): keep both ends, which also covers a thickness step.
      out.push(prev.end, cur.p)
      continue
    }
    const t = cross(sub(cur.p, prev.p), cur.dir) / denom
    out.push({ x: prev.p.x + prev.dir.x * t, y: prev.p.y + prev.dir.y * t })
  }
  return out
}
