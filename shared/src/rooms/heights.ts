// Wall heights from the floor default and per-room overrides (W2-2). A wall is as tall as the
// tallest room beside it; a wall beside no room takes the floor's height.
import type { Floor } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { pointInPolygon } from '../geometry/polygon'
import { deriveRooms, type Room } from './rooms'

export function roomHeight(floor: Floor, roomId: string): number {
  return floor.roomHeights[roomId] ?? floor.wallHeight
}

/**
 * Height of every wall on the floor, by wall id: the tallest room beside it. A wall's rooms are
 * the rooms it bounds, and, when it bounds fewer than two, the smallest room around its middle
 * (an island's outer side, or a stub wall standing inside a room).
 */
export function wallHeights(floor: Floor, rooms: readonly Room[] = deriveRooms(floor)): Map<string, number> {
  const pos = new Map(floor.corners.map((c) => [c.id, c] as const))
  const bySize = [...rooms].sort((a, b) => a.area - b.area)
  const out = new Map<string, number>()
  for (const w of floor.walls) {
    const sides = rooms.filter((r) => r.wallIds.includes(w.id))
    if (sides.length < 2) {
      const a = pos.get(w.from)
      const b = pos.get(w.to)
      const mid = a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null
      const around = mid ? bySize.find((r) => !sides.includes(r) && pointInPolygon(mid, r.polygon)) : undefined
      if (around) sides.push(around)
    }
    out.set(w.id, sides.length === 0 ? floor.wallHeight : Math.max(...sides.map((r) => roomHeight(floor, r.id))))
  }
  return out
}

/** A point strictly inside a counter-clockwise polygon: just inside the middle of one of its edges. */
export function interiorPoint(polygon: readonly Vec[]): Vec | null {
  const n = polygon.length
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % n]!
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len < 1e-9) continue
    const step = Math.min(10, len / 4)
    // left of the edge is inside for a counter-clockwise polygon
    const p = { x: (a.x + b.x) / 2 - ((b.y - a.y) / len) * step, y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * step }
    if (pointInPolygon(p, polygon)) return p
  }
  return null
}

/**
 * Room-height overrides after the walls changed. Room ids hash their boundary walls, so splitting
 * or joining rooms changes ids: a new room takes the tallest override among the old rooms it
 * overlaps (so a merge keeps the raised height, in whichever order the rooms are found). Overrides
 * for rooms that are gone are dropped.
 */
export function carryRoomHeights(before: Floor, after: Floor): Record<string, number> {
  const old = deriveRooms(before).filter((r) => before.roomHeights[r.id] !== undefined)
  const out: Record<string, number> = {}
  for (const room of deriveRooms(after)) {
    const kept = before.roomHeights[room.id]
    if (kept !== undefined) {
      out[room.id] = kept
      continue
    }
    // the old overridden rooms this one overlaps: one lies inside the other, either way round
    // (a split half lies in its old room; a merged room contains both old ones)
    const p = interiorPoint(room.polygon)
    const overlaps = old.filter((r) => {
      const q = interiorPoint(r.polygon)
      return (p !== null && pointInPolygon(p, r.polygon)) || (q !== null && pointInPolygon(q, room.polygon))
    })
    if (overlaps.length > 0) out[room.id] = Math.max(...overlaps.map((r) => before.roomHeights[r.id]!))
  }
  return out
}
