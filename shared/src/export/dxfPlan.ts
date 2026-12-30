// 2D DXF plan of one floor (W2-4): wall faces with gaps and jambs at openings, door swings,
// window glazing lines, wall centrelines (measure these: they equal the model), room outlines
// and labels. Millimetres, DXF 2007 (UTF-8, so Lithuanian names survive).
import { DxfWriter, Units, point3d } from '@tarikjabiri/dxf'
import type { Floor, Project, Wall } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { startFromWallStart } from '../model/openings'
import { deriveRooms } from '../rooms/rooms'
import { along, wallFaces, type WallFaces } from '../model3d/faces'
import { toCad } from './cad'

export const DXF_LAYERS = {
  wall: 'A-WALL',
  centreline: 'A-WALL-CNTR',
  door: 'A-DOOR',
  window: 'A-GLAZ',
  room: 'A-AREA',
  text: 'A-ANNO-TEXT',
} as const

const LAYER_COLOURS: Record<keyof typeof DXF_LAYERS, number> = { wall: 7, centreline: 8, door: 3, window: 5, room: 9, text: 7 }
const TEXT_MM = 200

type Draw = { line: (layer: string, a: Vec, b: Vec) => void; w: DxfWriter }

function drawer(w: DxfWriter): Draw {
  return {
    w,
    line: (layer, a, b) => {
      const p = toCad(a)
      const q = toCad(b)
      w.addLine(point3d(p.x, p.y, 0), point3d(q.x, q.y, 0), { layerName: layer })
    },
  }
}

const at = (f: WallFaces, s: number, side: number): Vec => ({
  x: f.from.x + f.dir.x * s + (f.normal.x * side * f.thickness) / 2,
  y: f.from.y + f.dir.y * s + (f.normal.y * side * f.thickness) / 2,
})

/** One wall face with the opening spans cut out. */
function face(d: Draw, f: WallFaces, side: 1 | -1, spans: [number, number][]) {
  const [a, b] = side === 1 ? f.left : f.right
  let s = along(f, a)
  let from = a
  for (const [s0, s1] of spans) {
    if (s0 > s) d.line(DXF_LAYERS.wall, from, at(f, s0, side))
    from = at(f, s1, side)
    s = s1
  }
  if (along(f, b) > s) d.line(DXF_LAYERS.wall, from, b)
}

function openings(d: Draw, f: WallFaces, wall: Wall) {
  for (const o of wall.openings) {
    const s0 = startFromWallStart(wall, o)
    const s1 = s0 + o.width.value
    d.line(DXF_LAYERS.wall, at(f, s0, 1), at(f, s0, -1))
    d.line(DXF_LAYERS.wall, at(f, s1, 1), at(f, s1, -1))
    if (o.kind === 'window') {
      for (const k of [-1 / 3, 1 / 3]) d.line(DXF_LAYERS.window, at(f, s0, k), at(f, s1, k))
    } else if (o.kind === 'door') {
      // hinged at the anchored end, opening to the wall's left side
      const hingeS = o.anchorCorner === wall.from ? s0 : s1
      const freeS = o.anchorCorner === wall.from ? s1 : s0
      const hinge = at(f, hingeS, 1)
      const leaf = { x: hinge.x + f.normal.x * o.width.value, y: hinge.y + f.normal.y * o.width.value }
      d.line(DXF_LAYERS.door, hinge, leaf)
      const h = toCad(hinge)
      const angleOf = (p: Vec) => {
        const c = toCad(p)
        return (Math.atan2(c.y - h.y, c.x - h.x) * 180) / Math.PI
      }
      const a1 = angleOf(leaf)
      const a2 = angleOf(at(f, freeS, 1))
      // DXF arcs run counter-clockwise from start to end; take the quarter between leaf and wall
      const ccw = ((a2 - a1 + 360) % 360) <= 180
      d.w.addArc(point3d(h.x, h.y, 0), o.width.value, ccw ? a1 : a2, ccw ? a2 : a1, { layerName: DXF_LAYERS.door })
    }
  }
}

function rooms(d: Draw, floor: Floor) {
  deriveRooms(floor).forEach((r, i) => {
    for (const loop of [r.polygon, ...r.holes]) {
      d.w.addLWPolyline(loop.map(toCad).map((p) => ({ point: { x: p.x, y: p.y } })), { flags: 1, layerName: DXF_LAYERS.room })
    }
    const c = toCad({ x: r.polygon.reduce((s, p) => s + p.x, 0) / r.polygon.length, y: r.polygon.reduce((s, p) => s + p.y, 0) / r.polygon.length })
    d.w.addText(point3d(c.x, c.y, 0), TEXT_MM, `Room ${i + 1}  ${(r.netArea / 1e6).toFixed(2)} m²`, { layerName: DXF_LAYERS.text })
  })
}

export function dxfPlan(project: Project, floorId: string): string {
  const floor = project.floors.find((f) => f.id === floorId)
  if (!floor) throw new Error(`no floor ${floorId}`)
  const w = new DxfWriter()
  w.setUnits(Units.Millimeters)
  for (const key of Object.keys(DXF_LAYERS) as (keyof typeof DXF_LAYERS)[]) w.addLayer(DXF_LAYERS[key], LAYER_COLOURS[key], 'Continuous')
  const d = drawer(w)
  const faces = new Map(wallFaces(floor).map((f) => [f.wallId, f]))
  for (const wall of floor.walls) {
    const f = faces.get(wall.id)!
    d.line(DXF_LAYERS.centreline, f.from, f.to)
    const spans = wall.openings
      .map((o) => [startFromWallStart(wall, o), startFromWallStart(wall, o) + o.width.value] as [number, number])
      .sort((a, b) => a[0] - b[0])
    face(d, f, 1, spans)
    face(d, f, -1, spans)
    openings(d, f, wall)
  }
  rooms(d, floor)
  const ys = floor.corners.map((c) => c.y)
  const xs = floor.corners.map((c) => c.x)
  const title = toCad({ x: xs.length ? Math.min(...xs) : 0, y: (ys.length ? Math.max(...ys) : 0) + 1000 })
  w.addText(point3d(title.x, title.y, 0), TEXT_MM * 1.5, `${project.name}: ${floor.name}`, { layerName: DXF_LAYERS.text })
  return w.stringify()
}
