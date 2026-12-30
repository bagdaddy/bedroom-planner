// 3D DXF (W3-4): each wall as prisms around its openings (model3d.wallPieces, mitred like the IFC,
// no booleans), as 3DFACEs; doors and windows as thin panels in their openings. Layers by floor and element
// type (F1-A-WALL, F1-A-DOOR, F1-A-GLAZ, … numbered from the lowest floor). Millimetres, CAD y up.
import { DxfWriter, Units, point3d } from '@tarikjabiri/dxf'
import type { Project } from '../model/schema'
import { buildingModel, wallPieces, type WallPiece, type WallSolid } from '../model3d/walls'
import type { Vec } from '../geometry/vec'
import { triangulate } from '../geometry/triangulate'
import { toCad } from './cad'

/** Thickness of the door and window panels. */
const PANEL = 50
const COLOURS = { wall: 7, door: 3, window: 5 } as const
const TYPES = { wall: 'A-WALL', door: 'A-DOOR', window: 'A-GLAZ' } as const

export function layer3d(floorNumber: number, kind: keyof typeof TYPES): string {
  return `F${floorNumber}-${TYPES[kind]}`
}

/** A plan outline from z0 to z1 (absolute) as 3DFACEs: a quad per side, triangles for the caps. */
function prism(w: DxfWriter, layer: string, outline: readonly Vec[], z0: number, z1: number) {
  const pts = outline.map(toCad)
  const at = (p: Vec, z: number) => point3d(p.x, p.y, z)
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!
    w.add3dFace(at(a, z0), at(b, z0), at(b, z1), at(a, z1), { layerName: layer })
  })
  for (const z of [z0, z1]) {
    for (const [i, j, k] of triangulate(pts)) w.add3dFace(at(pts[i]!, z), at(pts[j]!, z), at(pts[k]!, z), at(pts[k]!, z), { layerName: layer })
  }
}

/** A door or window panel: a thin box across the hole, centred in the wall. */
function panelOutline(s: WallSolid, u0: number, u1: number): Vec[] {
  const n = { x: -s.direction.y, y: s.direction.x }
  const p = (u: number, v: number) => ({ x: s.start.x + s.direction.x * u + n.x * v, y: s.start.y + s.direction.y * u + n.y * v })
  return [p(u0, -PANEL / 2), p(u1, -PANEL / 2), p(u1, PANEL / 2), p(u0, PANEL / 2)]
}

const piece = (w: DxfWriter, layer: string, s: WallSolid, b: WallPiece) => prism(w, layer, b.outline, s.baseZ + b.z0, s.baseZ + b.z1)

export function dxf3d(project: Project): string {
  const w = new DxfWriter()
  w.setUnits(Units.Millimeters)
  buildingModel(project).floors.forEach((floor, i) => {
    const n = i + 1
    for (const kind of Object.keys(TYPES) as (keyof typeof TYPES)[]) w.addLayer(layer3d(n, kind), COLOURS[kind], 'Continuous')
    for (const s of floor.walls) {
      for (const b of wallPieces(s)) piece(w, layer3d(n, 'wall'), s, b)
      for (const h of s.holes) {
        if (h.kind === 'gap') continue
        prism(w, layer3d(n, h.kind), panelOutline(s, h.u0, h.u1), s.baseZ + h.z0, s.baseZ + Math.min(h.z1, s.height))
      }
    }
  })
  return w.stringify()
}
