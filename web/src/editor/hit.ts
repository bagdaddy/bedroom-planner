// What is under a point: a corner, a wall, or empty floor. World units (mm).
import { deriveRooms, pointInPolygon, projectOnSegment, type Floor } from '@designi/shared'

export type Target =
  | { kind: 'corner'; id: string; at: { x: number; y: number } }
  | { kind: 'wall'; id: string; at: { x: number; y: number }; t: number }
  | { kind: 'free'; at: { x: number; y: number } }

/** Corners win over walls; walls need the point away from their ends. */
export function hitTest(floor: Floor, p: { x: number; y: number }, radius: number): Target {
  let best: { id: string; d: number; at: { x: number; y: number } } | null = null
  for (const c of floor.corners) {
    const d = Math.hypot(c.x - p.x, c.y - p.y)
    if (d <= radius && (!best || d < best.d)) best = { id: c.id, d, at: { x: c.x, y: c.y } }
  }
  if (best) return { kind: 'corner', id: best.id, at: best.at }

  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  let wall: { id: string; d: number; at: { x: number; y: number }; t: number } | null = null
  for (const w of floor.walls) {
    const a = pos.get(w.from)
    const b = pos.get(w.to)
    if (!a || !b) continue
    const hit = projectOnSegment(p, a, b)
    if (hit.distance <= radius && hit.t > 0 && hit.t < 1 && (!wall || hit.distance < wall.d)) {
      wall = { id: w.id, d: hit.distance, at: hit.point, t: hit.t }
    }
  }
  if (wall) return { kind: 'wall', id: wall.id, at: wall.at, t: wall.t }
  return { kind: 'free', at: { x: p.x, y: p.y } }
}

/** The smallest room containing the point, if any (a room inside a room wins). */
export function roomAt(floor: Floor, p: { x: number; y: number }): string | null {
  const inside = deriveRooms(floor).filter((r) => pointInPolygon(p, r.polygon))
  return inside.sort((a, b) => a.area - b.area)[0]?.id ?? null
}
