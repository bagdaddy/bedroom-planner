// Wall faces in plan, with clean corners: each face line stops where it meets the face of the
// next wall around the corner (a mitre). Used by the 2D DXF plan and the IFC wall bodies.
import type { Floor, Wall } from '../model/schema'
import type { Vec } from '../geometry/vec'

/** Faces of one wall, from its from-corner to its to-corner. `left` is offset by +normal. */
export type WallFaces = {
  wallId: string
  from: Vec
  to: Vec
  /** Unit vector from `from` to `to`, and its left normal (-dy, dx). */
  dir: Vec
  normal: Vec
  thickness: number
  left: [Vec, Vec]
  right: [Vec, Vec]
}

/** Beyond this many thicknesses a mitre is too sharp to be useful; the face is cut square instead. */
const MAX_MITRE = 4

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k })
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x
const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(a.x, a.y))
const leftOf = (d: Vec): Vec => ({ x: -d.y, y: d.x })

type Spoke = { wall: Wall; out: Vec; angle: number }

function spokes(floor: Floor, cornerId: string, pos: Map<string, Vec>): Spoke[] {
  const c = pos.get(cornerId)!
  return floor.walls
    .filter((w) => w.from === cornerId || w.to === cornerId)
    .map((wall) => {
      const out = unit(sub(pos.get(wall.from === cornerId ? wall.to : wall.from)!, c))
      return { wall, out, angle: Math.atan2(out.y, out.x) }
    })
    .sort((a, b) => a.angle - b.angle)
}

/**
 * Where the face on `side` (+1 left of the outward direction, -1 right) of `wall` ends at a corner.
 * The left face meets the right face of the next wall counter-clockwise, and vice versa.
 */
function faceEnd(c: Vec, around: Spoke[], wall: Wall, side: 1 | -1): Vec {
  const i = around.findIndex((s) => s.wall.id === wall.id)
  const me = around[i]!
  const offset = scale(leftOf(me.out), (side * wall.thickness.value) / 2)
  const square = add(c, offset)
  if (around.length < 2) return square
  const other = around[(i + (side === 1 ? 1 : around.length - 1)) % around.length]!
  const otherOffset = scale(leftOf(other.out), (-side * other.wall.thickness.value) / 2)
  const denom = cross(me.out, other.out)
  if (Math.abs(denom) < 1e-9) return square
  // c + offset + s*me.out = c + otherOffset + r*other.out
  const s = cross(sub(otherOffset, offset), other.out) / denom
  const limit = MAX_MITRE * Math.max(wall.thickness.value, other.wall.thickness.value)
  return Math.abs(s) > limit ? square : add(square, scale(me.out, s))
}

export function wallFaces(floor: Floor): WallFaces[] {
  const pos = new Map(floor.corners.map((c) => [c.id, { x: c.x, y: c.y }] as [string, Vec]))
  const around = new Map(floor.corners.map((c) => [c.id, spokes(floor, c.id, pos)] as [string, Spoke[]]))
  return floor.walls.map((w) => {
    const from = pos.get(w.from)!
    const to = pos.get(w.to)!
    const dir = unit(sub(to, from))
    // seen from the to-corner the wall points back, so its left face is that corner's right face
    return {
      wallId: w.id,
      from,
      to,
      dir,
      normal: leftOf(dir),
      thickness: w.thickness.value,
      left: [faceEnd(from, around.get(w.from)!, w, 1), faceEnd(to, around.get(w.to)!, w, -1)],
      right: [faceEnd(from, around.get(w.from)!, w, -1), faceEnd(to, around.get(w.to)!, w, 1)],
    }
  })
}

/** Distance of a point along the wall from its from-corner (negative before it). */
export function along(f: WallFaces, p: Vec): number {
  return (p.x - f.from.x) * f.dir.x + (p.y - f.from.y) * f.dir.y
}
