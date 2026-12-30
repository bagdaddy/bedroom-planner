// Rooms are derived from walls, never stored: each bounded face of the planar wall graph is a room.
import type { Floor } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { offsetEdges, perimeter, pointInPolygon, signedArea } from '../geometry/polygon'

export type Room = {
  /** Deterministic: depends only on the set of boundary walls (see roomIdFor). */
  readonly id: string
  readonly floorId: string
  /** Boundary corners in order, counter-clockwise. */
  readonly cornerIds: readonly string[]
  /** Boundary walls, one per edge, in the same order as cornerIds. */
  readonly wallIds: readonly string[]
  readonly polygon: readonly Vec[]
  /** Centreline boundaries of rooms nested inside this one. */
  readonly holes: readonly (readonly Vec[])[]
  /** mm², on wall centrelines, holes removed. */
  readonly area: number
  /** mm², between inner wall faces, holes removed. What a kadastro table lists. */
  readonly netArea: number
  /** mm, centreline. */
  readonly perimeter: number
}

type HalfEdge = { from: string; to: string; wallId: string; angle: number }
type Face = { cornerIds: string[]; wallIds: string[]; polygon: Vec[]; area: number }

/** Faces smaller than this are slivers from overlapping walls, not rooms. */
const MIN_ROOM_AREA_MM2 = 1

/** FNV-1a over the sorted wall ids: short, stable, and the same in every runtime. */
export function roomIdFor(wallIds: readonly string[]): string {
  const key = [...new Set(wallIds)].sort().join('|')
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `r-${h.toString(36)}`
}

export function deriveRooms(floor: Floor): Room[] {
  const faces = traceFaces(floor)
  const rooms = faces.filter((f) => f.area > MIN_ROOM_AREA_MM2)
  const outers = faces.filter((f) => f.area < -MIN_ROOM_AREA_MM2)
  const thickness = new Map(floor.walls.map((w) => [w.id, w.thickness.value]))

  return rooms.map((face) => {
    // A component's outer boundary is a hole in the smallest room that contains it.
    const holes = outers.filter((o) => smallestContaining(rooms, o) === face)
    const area = face.area - holes.reduce((s, h) => s + Math.abs(h.area), 0)
    const netArea =
      Math.abs(signedArea(netPolygon(face, thickness))) -
      holes.reduce((s, h) => s + Math.abs(signedArea(netPolygon(h, thickness))), 0)
    return {
      id: roomIdFor(face.wallIds),
      floorId: floor.id,
      cornerIds: face.cornerIds,
      wallIds: face.wallIds,
      polygon: face.polygon,
      holes: holes.map((h) => h.polygon),
      area,
      netArea,
      perimeter: perimeter(face.polygon),
    }
  })
}

function smallestContaining(rooms: readonly Face[], outer: Face): Face | undefined {
  const probe = outer.polygon[0]
  if (!probe) return undefined
  const own = new Set(outer.wallIds)
  return rooms
    .filter((r) => !r.wallIds.some((w) => own.has(w)) && pointInPolygon(probe, r.polygon))
    .sort((a, b) => a.area - b.area)[0]
}

/** Every face of the wall graph. Bounded faces come out counter-clockwise (positive area). */
function traceFaces(floor: Floor): Face[] {
  const pos = new Map(floor.corners.map((c) => [c.id, { x: c.x, y: c.y }]))
  const out = new Map<string, HalfEdge[]>()
  const add = (h: HalfEdge) => out.set(h.from, [...(out.get(h.from) ?? []), h])
  for (const w of floor.walls) {
    const a = pos.get(w.from)
    const b = pos.get(w.to)
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue
    add({ from: w.from, to: w.to, wallId: w.id, angle: Math.atan2(b.y - a.y, b.x - a.x) })
    add({ from: w.to, to: w.from, wallId: w.id, angle: Math.atan2(a.y - b.y, a.x - b.x) })
  }
  for (const list of out.values()) list.sort((x, y) => x.angle - y.angle)

  const key = (h: HalfEdge) => `${h.from}>${h.to}>${h.wallId}`
  const visited = new Set<string>()
  const faces: Face[] = []
  for (const list of out.values()) {
    for (const start of list) {
      if (visited.has(key(start))) continue
      const cornerIds: string[] = []
      const wallIds: string[] = []
      let e: HalfEdge = start
      while (!visited.has(key(e))) {
        visited.add(key(e))
        cornerIds.push(e.from)
        wallIds.push(e.wallId)
        e = nextHalfEdge(out, e)
      }
      const polygon = cornerIds.map((id) => pos.get(id)!)
      faces.push({ cornerIds, wallIds, polygon, area: signedArea(polygon) })
    }
  }
  return faces
}

/** At the far end, turn to the outgoing edge just clockwise of the way back: keeps the face on the left. */
function nextHalfEdge(out: ReadonlyMap<string, HalfEdge[]>, e: HalfEdge): HalfEdge {
  const around = out.get(e.to)!
  const back = around.findIndex((h) => h.to === e.from && h.wallId === e.wallId)
  return around[(back - 1 + around.length) % around.length]!
}

/** The face boundary moved off the centreline by half of each wall's thickness, spikes removed. */
function netPolygon(face: Face, thickness: ReadonlyMap<string, number>): Vec[] {
  const { polygon, wallIds } = withoutSpikes(face)
  if (polygon.length < 3) return []
  return offsetEdges(polygon, wallIds.map((w) => (thickness.get(w) ?? 0) / 2))
}

/** Dangling walls appear as there-and-back edges; drop them before offsetting. */
function withoutSpikes(face: Face): { polygon: Vec[]; wallIds: string[] } {
  let ids = [...face.cornerIds]
  let walls = [...face.wallIds]
  let pts = [...face.polygon]
  let changed = true
  const rotate = <T,>(xs: T[], k: number): T[] => [...xs.slice(k), ...xs.slice(0, k)]
  while (changed && ids.length >= 3) {
    changed = false
    const n = ids.length
    // walls[k] runs ids[k] -> ids[k+1]. The same wall twice in a row is a there-and-back spike.
    const prev = walls.findIndex((w, k) => w === walls[(k + 1) % n])
    if (prev >= 0) {
      // Rotate so the spike is edges 0 and 1 (tip at ids[1], back at ids[2] === ids[0]), then cut it out.
      ids = rotate(ids, prev).filter((_, k) => k !== 1 && k !== 2)
      pts = rotate(pts, prev).filter((_, k) => k !== 1 && k !== 2)
      walls = rotate(walls, prev).slice(2)
      changed = true
    }
  }
  return { polygon: pts, wallIds: walls }
}
