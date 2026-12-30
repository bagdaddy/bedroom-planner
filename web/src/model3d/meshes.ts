// three.js geometry from the shared building model. Plan x stays x, plan y becomes z, and height
// is y (three's up axis); looking down from +y, the view matches the 2D plan. Units are mm.
import { BufferGeometry, ExtrudeGeometry, Matrix4, Path, Shape, Vector2, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { wallPieces, type Slab, type WallSolid } from '@designi/shared'

/** A plan outline from z0 to z1 as a solid: plan x stays x, plan y becomes z, z becomes y (up). */
function prismGeometry(outline: readonly { x: number; y: number }[], z0: number, z1: number): BufferGeometry {
  // the shape is drawn at (x, -y) and its basis maps shape y to -z: a rotation, not a mirror, so
  // the faces keep pointing outwards
  const shape = new Shape(outline.map((p) => new Vector2(p.x, -p.y)))
  const g = new ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false })
  g.applyMatrix4(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)).setPosition(0, z0, 0))
  return g
}

/** A wall: its mitred outline as prisms around the openings (shared wallPieces), merged into one. */
export function wallGeometry(s: WallSolid): BufferGeometry {
  const parts = wallPieces(s).map((p) => prismGeometry(p.outline, s.baseZ + p.z0, s.baseZ + p.z1))
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()))
  parts.forEach((g) => g.dispose())
  return merged ?? new BufferGeometry()
}

/** A floor slab under a room: its outline extruded downwards from the floor level. */
export function slabGeometry(slab: Slab): BufferGeometry {
  const shape = new Shape(slab.outline.map((p) => new Vector2(p.x, p.y)))
  for (const h of slab.holes) shape.holes.push(new Path(h.map((p) => new Vector2(p.x, p.y))))
  const g = new ExtrudeGeometry(shape, { depth: Math.max(slab.thickness, 1), bevelEnabled: false })
  g.applyMatrix4(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)).setPosition(0, slab.topZ, 0))
  return g
}
