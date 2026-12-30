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
  /** What the soft term aims at: the stored drawn angle for this pair, else the current angle. */
  drawn: number
  /** Snapped target, when the pair snaps. */
  snapTo?: number
  /** Exactly two walls meet here (a typed angle and the shown snap apply only to these). */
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
 * The wall pairs whose angle the solver holds, at each corner. Every pair is ordered by wall id
 * (angle CCW from the lower id to the higher), so its stored drawn angle keeps its meaning.
 * - Two walls: their one pair.
 * - k > 2 walls: the k - 1 angularly adjacent pairs (the widest gap is left out, as they would
 *   sum to 360), plus any other pair whose drawn angle snaps, so a stub wall cannot silently
 *   undo a room's right angle.
 */
export function anglePairs(floor: Floor): AnglePair[] {
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const at = wallsAt(floor)
  const pairs: AnglePair[] = []
  for (const c of floor.corners) {
    const walls = (at.get(c.id) ?? [])
      .map((w) => ({ id: w.id, h: heading(c, pos.get(otherEnd(w, c.id))!) }))
      .sort((x, y) => x.h - y.h)
    if (walls.length < 2) continue
    const make = (p: string, q: string): AnglePair => {
      const [a, b] = p < q ? [p, q] : [q, p]
      const current = ccw(walls.find((w) => w.id === a)!.h, walls.find((w) => w.id === b)!.h)
      const drawn = drawnOf(c, a, b) ?? current
      const snapTo = c.snapOff ? undefined : snapTarget(drawn)
      return { corner: c.id, a, b, current, drawn, twoWall: walls.length === 2, ...(snapTo !== undefined ? { snapTo } : {}) }
    }
    if (walls.length === 2) {
      pairs.push(make(walls[0]!.id, walls[1]!.id))
      continue
    }
    const adjacent = dropWidest(walls.map((x, i) => {
      const next = walls[(i + 1) % walls.length]!
      return { a: x.id, b: next.id, deg: ccw(x.h, next.h) }
    })).map((g) => make(g.a, g.b))
    const key = (p: AnglePair) => `${p.a}|${p.b}`
    const held = new Set(adjacent.map(key))
    const others: AnglePair[] = []
    for (let i = 0; i < walls.length; i++) {
      for (let j = i + 1; j < walls.length; j++) {
        const p = make(walls[i]!.id, walls[j]!.id)
        if (!held.has(key(p)) && p.snapTo !== undefined) others.push(p)
      }
    }
    pairs.push(...adjacent, ...others)
  }
  return pairs
}

/** The stored drawn angle CCW from wall a to wall b, if this corner still has one for that pair. */
function drawnOf(c: Corner, a: string, b: string): number | undefined {
  for (const d of c.drawn ?? []) {
    if (d.a === a && d.b === b) return d.deg
    if (d.a === b && d.b === a) return 360 - d.deg
  }
  return undefined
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
  const ref = floor.referencePoint ?? { x: 0, y: 0 }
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
