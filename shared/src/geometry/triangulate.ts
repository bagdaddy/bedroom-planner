// Ear-clipping triangulation of a simple polygon (no holes): enough for wall outlines.
import type { Vec } from './vec'

const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

function inside(p: Vec, a: Vec, b: Vec, c: Vec): boolean {
  return cross(a, b, p) > 1e-9 && cross(b, c, p) > 1e-9 && cross(c, a, p) > 1e-9
}

/** Triangles as index triples into `poly`, in either winding. */
export function triangulate(poly: readonly Vec[]): [number, number, number][] {
  const signed = poly.reduce((s, p, i) => s + cross({ x: 0, y: 0 }, p, poly[(i + 1) % poly.length]!), 0)
  const idx = poly.map((_, i) => i)
  if (signed < 0) idx.reverse()
  const out: [number, number, number][] = []
  let guard = idx.length * idx.length
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const [ia, ib, ic] = [idx[(i + idx.length - 1) % idx.length]!, idx[i]!, idx[(i + 1) % idx.length]!]
      const [a, b, c] = [poly[ia]!, poly[ib]!, poly[ic]!]
      if (cross(a, b, c) <= 1e-9) continue
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(poly[j]!, a, b, c))) continue
      out.push([ia, ib, ic])
      idx.splice(i, 1)
      clipped = true
      break
    }
    // only degenerate (collinear) corners left: drop one and go on
    if (!clipped) idx.splice(idx.findIndex((_, i) => cross(poly[idx[(i + idx.length - 1) % idx.length]!]!, poly[idx[i]!]!, poly[idx[(i + 1) % idx.length]!]!) <= 1e-9), 1)
  }
  if (idx.length === 3) out.push([idx[0]!, idx[1]!, idx[2]!])
  return out
}
