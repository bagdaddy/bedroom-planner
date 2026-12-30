// 3D DXF (W3-4): each wall as boxes around its openings (model3d.wallBoxes, no booleans), each box
// six 3DFACEs; doors and windows as thin panels in their openings. Layers by floor and element
// type (F1-A-WALL, F1-A-DOOR, F1-A-GLAZ, … numbered from the lowest floor). Millimetres, CAD y up.
import { DxfWriter, Units, point3d } from '@tarikjabiri/dxf'
import type { Project } from '../model/schema'
import { buildingModel, wallBoxes, type WallBox, type WallSolid } from '../model3d/walls'
import { toCad } from './cad'

/** Thickness of the door and window panels. */
const PANEL = 50
const COLOURS = { wall: 7, door: 3, window: 5 } as const
const TYPES = { wall: 'A-WALL', door: 'A-DOOR', window: 'A-GLAZ' } as const

export function layer3d(floorNumber: number, kind: keyof typeof TYPES): string {
  return `F${floorNumber}-${TYPES[kind]}`
}

type P3 = { x: number; y: number; z: number }

/** A point in the wall's frame (u along, v across, z up) in CAD coordinates. */
function worldOf(s: WallSolid) {
  const across = { x: -s.direction.y, y: s.direction.x }
  return (u: number, v: number, z: number): P3 => {
    const c = toCad({ x: s.start.x + s.direction.x * u + across.x * v, y: s.start.y + s.direction.y * u + across.y * v })
    return { x: c.x, y: c.y, z: s.baseZ + z }
  }
}

function box(w: DxfWriter, layer: string, at: (u: number, v: number, z: number) => P3, b: WallBox, v0: number, v1: number) {
  const p = (u: number, v: number, z: number) => {
    const q = at(u, v, z)
    return point3d(q.x, q.y, q.z)
  }
  const quads: [number, number, number][][] = [
    [[b.u0, v0, b.z0], [b.u1, v0, b.z0], [b.u1, v1, b.z0], [b.u0, v1, b.z0]], // bottom
    [[b.u0, v0, b.z1], [b.u1, v0, b.z1], [b.u1, v1, b.z1], [b.u0, v1, b.z1]], // top
    [[b.u0, v0, b.z0], [b.u1, v0, b.z0], [b.u1, v0, b.z1], [b.u0, v0, b.z1]], // face
    [[b.u0, v1, b.z0], [b.u1, v1, b.z0], [b.u1, v1, b.z1], [b.u0, v1, b.z1]], // other face
    [[b.u0, v0, b.z0], [b.u0, v1, b.z0], [b.u0, v1, b.z1], [b.u0, v0, b.z1]], // start end
    [[b.u1, v0, b.z0], [b.u1, v1, b.z0], [b.u1, v1, b.z1], [b.u1, v0, b.z1]], // far end
  ]
  for (const q of quads) w.add3dFace(p(...q[0]!), p(...q[1]!), p(...q[2]!), p(...q[3]!), { layerName: layer })
}

export function dxf3d(project: Project): string {
  const w = new DxfWriter()
  w.setUnits(Units.Millimeters)
  buildingModel(project).floors.forEach((floor, i) => {
    const n = i + 1
    for (const kind of Object.keys(TYPES) as (keyof typeof TYPES)[]) w.addLayer(layer3d(n, kind), COLOURS[kind], 'Continuous')
    for (const s of floor.walls) {
      const at = worldOf(s)
      for (const b of wallBoxes(s)) box(w, layer3d(n, 'wall'), at, b, -s.thickness / 2, s.thickness / 2)
      for (const h of s.holes) {
        if (h.kind === 'gap') continue
        box(w, layer3d(n, h.kind), at, { u0: h.u0, u1: h.u1, z0: h.z0, z1: Math.min(h.z1, s.height) }, -PANEL / 2, PANEL / 2)
      }
    }
  })
  return w.stringify()
}
