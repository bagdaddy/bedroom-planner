// The solver's view of a floor: components, anchors, angle pairs between walls, and snapping.
import type { Corner, Floor, Wall } from '../model/schema'
import { heading } from '../geometry/vec'

/** Snap an angle (degrees) to the nearest multiple of 45 when within this many degrees. */
export const SNAP_WITHIN_DEG = 3

export type AnglePair = {
  corner: string
  /** Walls leaving the corner; the angle is measured counter-clockwise from wall a to wall b. */
  a: string
  b: string
  /** Angle as currently drawn, degrees in (0, 360). */
  current: number
  /** What the soft term aims at: the stored drawn angle at a two-wall corner, else the current angle. */
  drawn: number
  /** Snapped target, when the pair snaps. */
  snapTo?: number
  /** Exactly two walls meet here (drawn and snap are stored only for these). */
  twoWall: boolean
}

/** CCW angle in (0, 360] from heading ha to heading hb, degrees. */
export function ccw(ha: number, hb: number): number {
  const g = hb - ha
  return g <= 0 ? g + 360 : g
}

export function otherEnd(w: Wall, corner: string): string {
  return w.from === corner ? w.to : w.from
}

export function snapTarget(deg: number): number | undefined {
  const target = Math.round(deg / 45) * 45
  return Math.abs(deg - target) <= SNAP_WITHIN_DEG && target > 0 && target < 360 ? target : undefined
}

export function wallsAt(floor: Floor): Map<string, Wall[]> {
  const at = new Map<string, Wall[]>(floor.corners.map((c) => [c.id, []]))
  for (const w of floor.walls) {
    at.get(w.from)?.push(w)
    at.get(w.to)?.push(w)
  }
  return at
}

/**
 * Pairs of angularly adjacent walls at each corner. A two-wall corner gives one pair; a corner
 * with k > 2 walls gives k - 1 pairs (the widest gap is left out, as the pairs would sum to 360).
 */
export function anglePairs(floor: Floor): AnglePair[] {
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const at = wallsAt(floor)
  const pairs: AnglePair[] = []
  for (const c of floor.corners) {
    const walls = (at.get(c.id) ?? [])
      .map((w) => ({ w, h: heading(c, pos.get(otherEnd(w, c.id))!) }))
      .sort((x, y) => x.h - y.h)
    if (walls.length < 2) continue
    if (walls.length === 2) {
      // Order by id so the stored drawn angle keeps its meaning however the walls turn.
      const [x, y] = [...walls].sort((p, q) => (p.w.id < q.w.id ? -1 : 1)) as [typeof walls[number], typeof walls[number]]
      const current = ccw(x.h, y.h)
      // the stored angle counts only while the wall it was measured from is still at this corner
      const drawn = c.drawn?.from === x.w.id ? c.drawn.deg : c.drawn?.from === y.w.id ? 360 - c.drawn.deg : current
      const snapTo = c.snapOff ? undefined : snapTarget(drawn)
      pairs.push({ corner: c.id, a: x.w.id, b: y.w.id, current, drawn, twoWall: true, ...(snapTo !== undefined ? { snapTo } : {}) })
      continue
    }
    const gaps = walls.map((x, i) => {
      const next = walls[(i + 1) % walls.length]!
      return { a: x.w.id, b: next.w.id, deg: ccw(x.h, next.h) }
    })
    for (const g of dropWidest(gaps)) {
      const snapTo = c.snapOff ? undefined : snapTarget(g.deg)
      pairs.push({ corner: c.id, a: g.a, b: g.b, current: g.deg, drawn: g.deg, twoWall: false, ...(snapTo !== undefined ? { snapTo } : {}) })
    }
  }
  return pairs
}

function dropWidest<T extends { deg: number }>(gaps: T[]): T[] {
  let widest = 0
  gaps.forEach((g, i) => {
    if (g.deg > gaps[widest]!.deg) widest = i
  })
  return gaps.filter((_, i) => i !== widest)
}

/** Connected components of the wall graph, as sets of corner ids. Corners without walls are left out. */
export function components(floor: Floor): string[][] {
  const at = wallsAt(floor)
  const seen = new Set<string>()
  const out: string[][] = []
  for (const c of floor.corners) {
    if (seen.has(c.id) || (at.get(c.id) ?? []).length === 0) continue
    const comp: string[] = []
    const stack = [c.id]
    seen.add(c.id)
    while (stack.length) {
      const id = stack.pop()!
      comp.push(id)
      for (const w of at.get(id) ?? []) {
        const o = otherEnd(w, id)
        if (!seen.has(o)) {
          seen.add(o)
          stack.push(o)
        }
      }
    }
    out.push(comp)
  }
  return out
}

/**
 * The anchor of one component: the floor's stored anchor if it is in the component, else the
 * `from` corner of the first confirmed wall, else the corner nearest the reference point.
 */
export function anchorOf(floor: Floor, comp: readonly string[]): string {
  const inComp = new Set(comp)
  const stored = floor.anchorCornerIds.find((a) => inComp.has(a))
  if (stored) return stored
  const confirmed = floor.walls.find((w) => w.length.confirmed && inComp.has(w.from))
  if (confirmed) return confirmed.from
  const ref = floor.referencePoint
  const corners = floor.corners.filter((c) => inComp.has(c.id))
  return corners.reduce((best, c) => (Math.hypot(c.x - ref.x, c.y - ref.y) < Math.hypot(best.x - ref.x, best.y - ref.y) ? c : best)).id
}

/** Interior angle at each corner that sits on a room boundary (degrees), from a CCW room polygon. */
export function interiorAngle(prev: Corner | { x: number; y: number }, cur: { x: number; y: number }, next: { x: number; y: number }): number {
  const ax = prev.x - cur.x
  const ay = prev.y - cur.y
  const bx = next.x - cur.x
  const by = next.y - cur.y
  const deg = (Math.atan2(bx * ay - by * ax, bx * ax + by * ay) * 180) / Math.PI
  return deg <= 0 ? deg + 360 : deg
}
