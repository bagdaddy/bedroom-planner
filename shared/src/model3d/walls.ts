// 3D geometry of the building for the 3D view and the 3D DXF (W2-3, W3-4). A wall is its mitred
// plan outline (faces.ts, shared with IFC and the 2D DXF) made into vertical prisms around its
// openings; nothing here uses boolean geometry.
import type { Floor, Project, Wall } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { startFromWallStart } from '../model/openings'
import { deriveRooms } from '../rooms/rooms'
import { wallHeights } from '../rooms/heights'
import { wallFaces, type WallFaces } from './faces'

export type Hole = { openingId: string; kind: 'door' | 'window' | 'gap'; u0: number; u1: number; z0: number; z1: number }

export type WallSolid = {
  wallId: string
  /** The wall's from-corner, on its centreline. */
  start: Vec
  /** Unit vector along the wall, from its from-corner to its to-corner. */
  direction: Vec
  /** Centreline length, corner to corner. */
  length: number
  thickness: number
  /** Plan outline with mitred ends (model3d/faces.ts): the same as IFC and the 2D DXF. */
  outline: Vec[]
  /** Bottom of the wall: the floor's elevation. */
  baseZ: number
  height: number
  /** In the wall's own frame: u from `start` along the centreline, z from `baseZ`. Sorted, never overlapping. */
  holes: Hole[]
}

/** A vertical prism of solid wall: a plan outline from z0 to z1 above the wall's base. */
export type WallPiece = { outline: Vec[]; z0: number; z1: number }

export type Slab = { roomId: string; outline: Vec[]; holes: Vec[][]; topZ: number; thickness: number }

export type FloorModel = { floorId: string; name: string; elevation: number; walls: WallSolid[]; slabs: Slab[] }

export type BuildingModel = { floors: FloorModel[] }

/** Holes along the wall, clipped to it; an opening squeezed into the one before it is cut back. */
function holesOf(wall: Wall, length: number): Hole[] {
  const raw = wall.openings
    .map((o): Hole => {
      const u0 = startFromWallStart(wall, o)
      return { openingId: o.id, kind: o.kind, u0, u1: u0 + o.width.value, z0: o.kind === 'window' ? o.sill : 0, z1: o.head }
    })
    .sort((a, b) => a.u0 - b.u0)
  const out: Hole[] = []
  for (const h of raw) {
    const u0 = Math.max(h.u0, out.at(-1)?.u1 ?? 0, 0)
    const u1 = Math.min(h.u1, length)
    if (u1 - u0 > 1e-6) out.push({ ...h, u0, u1 })
  }
  return out
}

export function wallSolid(floor: Floor, wall: Wall, height: number, faces?: WallFaces): WallSolid {
  const f = faces ?? wallFaces(floor).find((x) => x.wallId === wall.id)!
  const length = Math.hypot(f.to.x - f.from.x, f.to.y - f.from.y)
  return {
    wallId: wall.id,
    start: f.from,
    direction: f.dir,
    length,
    thickness: wall.thickness.value,
    outline: footprint(f),
    baseZ: floor.elevation,
    height,
    holes: holesOf(wall, length),
  }
}

/** The mitred plan outline of a wall, without repeated points. */
export function footprint(f: WallFaces): Vec[] {
  const pts = [f.left[0], f.left[1], f.to, f.right[1], f.right[0], f.from]
  return pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length]!
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6
  })
}

/** Keeps the part of a polygon where `side(p) >= 0` (one Sutherland–Hodgman step, side linear). */
function clip(poly: readonly Vec[], side: (p: Vec) => number): Vec[] {
  const out: Vec[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const sa = side(a)
    const sb = side(b)
    if (sa >= 0) out.push(a)
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb)
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
  }
  return out
}

/**
 * The wall as prisms: its outline cut into columns at every hole edge (the end columns keep the
 * mitred ends), each column split in height around the holes that cross it. No booleans.
 */
export function wallPieces(s: WallSolid): WallPiece[] {
  const u = (p: Vec) => (p.x - s.start.x) * s.direction.x + (p.y - s.start.y) * s.direction.y
  const cuts = [...new Set(s.holes.flatMap((h) => [h.u0, h.u1]))].sort((a, b) => a - b)
  const bounds = [-Infinity, ...cuts, Infinity]
  const pieces: WallPiece[] = []
  for (let i = 0; i < bounds.length - 1; i++) {
    const lo = bounds[i]!
    const hi = bounds[i + 1]!
    let outline = [...s.outline]
    if (Number.isFinite(lo)) outline = clip(outline, (p) => u(p) - lo)
    if (Number.isFinite(hi)) outline = clip(outline, (p) => hi - u(p))
    if (outline.length < 3) continue
    const mid = Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : Number.isFinite(lo) ? lo + 1e-3 : hi - 1e-3
    const gaps = s.holes.filter((h) => h.u0 < mid && h.u1 > mid).map((h) => [Math.max(0, h.z0), Math.min(s.height, h.z1)] as const).sort((a, b) => a[0] - b[0])
    let z = 0
    for (const [g0, g1] of gaps) {
      if (g0 > z) pieces.push({ outline, z0: z, z1: g0 })
      z = Math.max(z, g1)
    }
    if (z < s.height) pieces.push({ outline, z0: z, z1: s.height })
  }
  return pieces
}

export function floorModel(floor: Floor): FloorModel {
  const rooms = deriveRooms(floor)
  const heights = wallHeights(floor, rooms)
  return {
    floorId: floor.id,
    name: floor.name,
    elevation: floor.elevation,
    walls: (() => {
      const faces = new Map(wallFaces(floor).map((f) => [f.wallId, f]))
      return floor.walls.map((w) => wallSolid(floor, w, heights.get(w.id) ?? floor.wallHeight, faces.get(w.id)))
    })(),
    slabs: rooms.map((r) => ({ roomId: r.id, outline: [...r.polygon], holes: r.holes.map((h) => [...h]), topZ: floor.elevation, thickness: floor.slabThickness })),
  }
}

export function buildingModel(project: Project): BuildingModel {
  return { floors: [...project.floors].sort((a, b) => a.elevation - b.elevation).map(floorModel) }
}
