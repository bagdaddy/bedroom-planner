// Wall heights from the floor default and per-room overrides (W2-2). A wall is as tall as the
// tallest room beside it; a wall beside no room takes the floor's height.
import type { Floor } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { pointInPolygon } from '../geometry/polygon'
import { deriveRooms, type Room } from './rooms'

export function roomHeight(floor: Floor, roomId: string): number {
  return floor.roomHeights[roomId] ?? floor.wallHeight
}

/** Height of every wall on the floor, by wall id. */
export function wallHeights(floor: Floor, rooms: readonly Room[] = deriveRooms(floor)): Map<string, number> {
  const out = new Map(floor.walls.map((w) => [w.id, floor.wallHeight] as [string, number]))
  const touched = new Set<string>()
  for (const room of rooms) {
    const h = roomHeight(floor, room.id)
    for (const id of room.wallIds) {
      out.set(id, touched.has(id) ? Math.max(out.get(id)!, h) : h)
      touched.add(id)
    }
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
 * or joining rooms changes ids: a new room inherits the override of the smallest old room it lies
 * in. Overrides for rooms that are gone are dropped.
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
    const p = interiorPoint(room.polygon)
    if (!p) continue
    const home = old.filter((r) => pointInPolygon(p, r.polygon)).sort((a, b) => a.area - b.area)[0]
    if (home) out[room.id] = before.roomHeights[home.id]!
  }
  return out
}
