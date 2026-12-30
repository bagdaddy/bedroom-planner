// three.js geometry from the shared building model. Plan x stays x, plan y becomes z, and height
// is y (three's up axis); looking down from +y, the view matches the 2D plan. Units are mm.
import { BufferGeometry, ExtrudeGeometry, Matrix4, Path, Shape, Vector2, Vector3 } from 'three'
import type { Slab, WallSolid } from '@designi/shared'

/** A wall: its outline in (u, z) with holes for openings, extruded by its thickness and placed. */
export function wallGeometry(s: WallSolid): BufferGeometry {
  const outline = new Shape()
  outline.moveTo(0, 0)
  outline.lineTo(s.length, 0)
  outline.lineTo(s.length, s.height)
  outline.lineTo(0, s.height)
  outline.closePath()
  for (const h of s.holes) {
    const z0 = Math.max(h.z0, 0)
    const z1 = Math.min(h.z1, s.height)
    const u0 = Math.max(h.u0, 0)
    const u1 = Math.min(h.u1, s.length)
    if (z1 <= z0 || u1 <= u0) continue
    // an opening that reaches the floor would cut the outline; keep a hair of wall under it
    const bottom = z0 <= 0 ? 0.5 : z0
    const hole = new Path()
    hole.moveTo(u0, bottom)
    hole.lineTo(u0, z1)
    hole.lineTo(u1, z1)
    hole.lineTo(u1, bottom)
    hole.closePath()
    outline.holes.push(hole)
  }
  const g = new ExtrudeGeometry(outline, { depth: s.thickness, bevelEnabled: false })
  g.translate(0, 0, -s.thickness / 2)
  const along = new Vector3(s.direction.x, 0, s.direction.y)
  const up = new Vector3(0, 1, 0)
  const across = new Vector3().crossVectors(along, up)
  g.applyMatrix4(new Matrix4().makeBasis(along, up, across).setPosition(s.start.x, s.baseZ, s.start.y))
  return g
}

/** A floor slab under a room: its outline extruded downwards from the floor level. */
export function slabGeometry(slab: Slab): BufferGeometry {
  const shape = new Shape(slab.outline.map((p) => new Vector2(p.x, p.y)))
  for (const h of slab.holes) shape.holes.push(new Path(h.map((p) => new Vector2(p.x, p.y))))
  const g = new ExtrudeGeometry(shape, { depth: Math.max(slab.thickness, 1), bevelEnabled: false })
  g.applyMatrix4(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)).setPosition(0, slab.topZ, 0))
  return g
}
