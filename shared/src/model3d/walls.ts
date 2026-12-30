// 3D geometry of the building, shared by the 3D view, IFC and DXF export (W2-3, W2-5, W3-4).
// A wall is an outline in its own plane (u along the wall, z up) extruded by its thickness, with
// rectangular holes for openings; nothing here uses boolean geometry.
import type { Floor, Project, Wall } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { startFromWallStart } from '../model/openings'
import { deriveRooms } from '../rooms/rooms'
import { wallHeights } from '../rooms/heights'

export type Hole = { openingId: string; kind: 'door' | 'window' | 'gap'; u0: number; u1: number; z0: number; z1: number }

export type WallSolid = {
  wallId: string
  /** Plan point where the solid starts (the from-corner, pushed back by the corner extension). */
  start: Vec
  /** Unit vector along the wall, from its from-corner to its to-corner. */
  direction: Vec
  /** Along the wall, corner extensions included. */
  length: number
  thickness: number
  /** Bottom of the wall: the floor's elevation. */
  baseZ: number
  height: number
  /** In the wall's own frame: u from `start`, z from `baseZ`. */
  holes: Hole[]
}

/** A box of solid wall between openings, in the wall's own frame. */
export type WallBox = { u0: number; u1: number; z0: number; z1: number }

export type Slab = { roomId: string; outline: Vec[]; holes: Vec[][]; topZ: number; thickness: number }

export type FloorModel = { floorId: string; name: string; elevation: number; walls: WallSolid[]; slabs: Slab[] }

export type BuildingModel = { floors: FloorModel[] }

/** Half the thickest other wall meeting this one at the corner; 0 at a free end. */
function extensionAt(floor: Floor, wall: Wall, cornerId: string): number {
  const others = floor.walls.filter((w) => w.id !== wall.id && (w.from === cornerId || w.to === cornerId))
  return others.length === 0 ? 0 : Math.max(...others.map((w) => w.thickness.value)) / 2
}

export function wallSolid(floor: Floor, wall: Wall, height: number): WallSolid {
  const a = floor.corners.find((c) => c.id === wall.from)!
  const b = floor.corners.find((c) => c.id === wall.to)!
  const centre = Math.hypot(b.x - a.x, b.y - a.y)
  const direction = { x: (b.x - a.x) / centre, y: (b.y - a.y) / centre }
  const e0 = extensionAt(floor, wall, wall.from)
  const e1 = extensionAt(floor, wall, wall.to)
  const holes = wall.openings.map((o): Hole => {
    const u0 = e0 + startFromWallStart(wall, o)
    return { openingId: o.id, kind: o.kind, u0, u1: u0 + o.width.value, z0: o.kind === 'window' ? o.sill : 0, z1: o.head }
  })
  return {
    wallId: wall.id,
    start: { x: a.x - direction.x * e0, y: a.y - direction.y * e0 },
    direction,
    length: centre + e0 + e1,
    thickness: wall.thickness.value,
    baseZ: floor.elevation,
    height,
    holes: [...holes].sort((h, k) => h.u0 - k.u0),
  }
}

/**
 * The solid parts of a wall as boxes: the wall is cut into columns at every hole edge, and each
 * column keeps the z ranges no hole covers. Exact for rectangular openings, no booleans.
 */
export function wallBoxes(s: WallSolid): WallBox[] {
  const cuts = [...new Set([0, s.length, ...s.holes.flatMap((h) => [h.u0, h.u1])])]
    .filter((u) => u >= 0 && u <= s.length)
    .sort((a, b) => a - b)
  const boxes: WallBox[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const u0 = cuts[i]!
    const u1 = cuts[i + 1]!
    if (u1 - u0 < 1e-9) continue
    const mid = (u0 + u1) / 2
    const gaps = s.holes.filter((h) => h.u0 < mid && h.u1 > mid).map((h) => [Math.max(0, h.z0), Math.min(s.height, h.z1)] as const).sort((a, b) => a[0] - b[0])
    let z = 0
    for (const [g0, g1] of gaps) {
      if (g0 > z) boxes.push({ u0, u1, z0: z, z1: g0 })
      z = Math.max(z, g1)
    }
    if (z < s.height) boxes.push({ u0, u1, z0: z, z1: s.height })
  }
  return boxes
}

export function floorModel(floor: Floor): FloorModel {
  const rooms = deriveRooms(floor)
  const heights = wallHeights(floor, rooms)
  return {
    floorId: floor.id,
    name: floor.name,
    elevation: floor.elevation,
    walls: floor.walls.map((w) => wallSolid(floor, w, heights.get(w.id) ?? floor.wallHeight)),
    slabs: rooms.map((r) => ({ roomId: r.id, outline: [...r.polygon], holes: r.holes.map((h) => [...h]), topZ: floor.elevation, thickness: floor.slabThickness })),
  }
}

export function buildingModel(project: Project): BuildingModel {
  return { floors: [...project.floors].sort((a, b) => a.elevation - b.elevation).map(floorModel) }
}
