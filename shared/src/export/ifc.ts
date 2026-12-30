// IFC4 export (W2-5): Project > Site > Building > Storey per floor; walls contained in their
// storey; each opening an IfcOpeningElement that voids its wall and is filled by its door or
// window; a space per room. Walls are exported whole: Revit cuts the openings from the voids,
// so the app itself still does no boolean geometry. Millimetres, y flipped to CAD (see cad.ts).
import type { Floor, Opening, Project, Wall } from '../model/schema'
import type { Vec } from '../geometry/vec'
import { startFromWallStart } from '../model/openings'
import { deriveRooms } from '../rooms/rooms'
import { roomHeight, wallHeights } from '../rooms/heights'
import { wallFaces, type WallFaces } from '../model3d/faces'
import { toCad } from './cad'
import { NONE, StepWriter, enumOf, ifcGuid, list, real, stepString, type Ref } from './step'

/** Openings reach this far past each wall face, and below the floor for doors, so the cut is clean. */
const CUT_MARGIN = 50
/** Thickness of the simple door and window panels. */
const PANEL = 50

type Ctx = { s: StepWriter; key: (k: string) => string; body: Ref; origin: Ref; up: Ref; xAxis: Ref }

function point(c: Ctx, ...xyz: number[]): Ref {
  return c.s.add('IFCCARTESIANPOINT', list(xyz.map(real)))
}

function direction(c: Ctx, ...xyz: number[]): Ref {
  return c.s.add('IFCDIRECTION', list(xyz.map(real)))
}

function placement3d(c: Ctx, at: [number, number, number], xDir?: Vec): Ref {
  const origin = at.every((v) => v === 0) ? c.origin : point(c, ...at)
  return c.s.add('IFCAXIS2PLACEMENT3D', origin, xDir ? c.up : NONE, xDir ? direction(c, xDir.x, xDir.y, 0) : NONE)
}

function localPlacement(c: Ctx, relativeTo: Ref | null, at: [number, number, number], xDir?: Vec): Ref {
  return c.s.add('IFCLOCALPLACEMENT', relativeTo ?? NONE, placement3d(c, at, xDir))
}

function extrusion(c: Ctx, profile: Ref, depth: number, at: [number, number, number] = [0, 0, 0]): Ref {
  const solid = c.s.add('IFCEXTRUDEDAREASOLID', profile, placement3d(c, at), c.up, real(depth))
  const rep = c.s.add('IFCSHAPEREPRESENTATION', c.body, "'Body'", "'SweptSolid'", list([solid]))
  return c.s.add('IFCPRODUCTDEFINITIONSHAPE', NONE, NONE, list([rep]))
}

function closedPolyline(c: Ctx, pts: readonly Vec[]): Ref {
  const refs = pts.map((p) => point(c, p.x, p.y))
  return c.s.add('IFCPOLYLINE', list([...refs, refs[0]!]))
}

/** An outline, with voids for any holes in it (a room around an island). */
function polygonProfile(c: Ctx, pts: readonly Vec[], holes: readonly (readonly Vec[])[] = []): Ref {
  if (holes.length === 0) return c.s.add('IFCARBITRARYCLOSEDPROFILEDEF', enumOf('AREA'), NONE, closedPolyline(c, pts))
  return c.s.add('IFCARBITRARYPROFILEDEFWITHVOIDS', enumOf('AREA'), NONE, closedPolyline(c, pts), list(holes.map((h) => closedPolyline(c, h))))
}

function boxProfile(c: Ctx, x: number, y: number): Ref {
  const at = c.s.add('IFCAXIS2PLACEMENT2D', point(c, 0, 0), NONE)
  return c.s.add('IFCRECTANGLEPROFILEDEF', enumOf('AREA'), NONE, at, real(x), real(y))
}

/** The wall's frame in CAD: origin at its from-corner, x along it, y to its (CAD) left. */
function wallFrame(f: WallFaces) {
  const o = toCad(f.from)
  const to = toCad(f.to)
  const len = Math.hypot(to.x - o.x, to.y - o.y)
  const x = { x: (to.x - o.x) / len, y: (to.y - o.y) / len }
  const local = (p: Vec): Vec => {
    const q = toCad(p)
    return { x: (q.x - o.x) * x.x + (q.y - o.y) * x.y, y: -(q.x - o.x) * x.y + (q.y - o.y) * x.x }
  }
  return { origin: o, x, local }
}

function opening(c: Ctx, wallRef: Ref, wallPlacement: Ref, wall: Wall, o: Opening, contained: Ref[]) {
  const s0 = startFromWallStart(wall, o)
  const width = o.width.value
  const z0 = o.kind === 'window' ? o.sill : 0
  const bottom = z0 <= 0 ? -CUT_MARGIN : z0
  const centre: [number, number, number] = [s0 + width / 2, 0, bottom]
  const cut = c.s.add(
    'IFCOPENINGELEMENT', stepString(c.key(`opening:${o.id}`)), NONE, "'Opening'", NONE, NONE,
    localPlacement(c, wallPlacement, centre),
    extrusion(c, boxProfile(c, width, wall.thickness.value + 2 * CUT_MARGIN), o.head - bottom),
    NONE, enumOf('OPENING'),
  )
  c.s.add('IFCRELVOIDSELEMENT', stepString(c.key(`voids:${o.id}`)), NONE, NONE, NONE, wallRef, cut)
  if (o.kind === 'gap') return
  const height = o.head - z0
  const panel = extrusion(c, boxProfile(c, width, PANEL), height)
  const at = localPlacement(c, wallPlacement, [s0 + width / 2, 0, z0])
  const common = [stepString(c.key(`${o.kind}:${o.id}`)), NONE, stepString(o.kind === 'door' ? 'Door' : 'Window'), NONE, NONE, at, panel, NONE, real(height), real(width)]
  const filler = o.kind === 'door'
    ? c.s.add('IFCDOOR', ...common, enumOf('DOOR'), enumOf('SINGLE_SWING_LEFT'), NONE)
    : c.s.add('IFCWINDOW', ...common, enumOf('WINDOW'), enumOf('SINGLE_PANEL'), NONE)
  c.s.add('IFCRELFILLSELEMENT', stepString(c.key(`fills:${o.id}`)), NONE, NONE, NONE, cut, filler)
  contained.push(filler)
}

function walls(c: Ctx, floor: Floor, storeyPlacement: Ref, contained: Ref[]) {
  const heights = wallHeights(floor)
  const faces = new Map(wallFaces(floor).map((f) => [f.wallId, f]))
  floor.walls.forEach((wall, i) => {
    const f = faces.get(wall.id)!
    const frame = wallFrame(f)
    const outline = [f.left[0], f.left[1], f.to, f.right[1], f.right[0], f.from].map(frame.local)
    const at = localPlacement(c, storeyPlacement, [frame.origin.x, frame.origin.y, 0], frame.x)
    const ref = c.s.add(
      'IFCWALL', stepString(c.key(`wall:${wall.id}`)), NONE, stepString(`Wall ${i + 1}`), NONE, NONE,
      at, extrusion(c, polygonProfile(c, dedupe(outline)), heights.get(wall.id) ?? floor.wallHeight), NONE, enumOf('STANDARD'),
    )
    contained.push(ref)
    for (const o of wall.openings) opening(c, ref, at, wall, o, contained)
  })
}

/** Drops repeated points (a free wall end puts the corner on its end face). */
function dedupe(pts: Vec[]): Vec[] {
  return pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length]!
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6
  })
}

function spaces(c: Ctx, floor: Floor, storeyPlacement: Ref): Ref[] {
  return deriveRooms(floor).map((r, i) => {
    const at = localPlacement(c, storeyPlacement, [0, 0, 0])
    const shape = extrusion(c, polygonProfile(c, r.polygon.map(toCad), r.holes.map((h) => h.map(toCad))), roomHeight(floor, r.id))
    return c.s.add('IFCSPACE', stepString(c.key(`space:${floor.id}:${r.id}`)), NONE, stepString(`Room ${i + 1}`), NONE, NONE, at, shape, NONE, enumOf('ELEMENT'), enumOf('INTERNAL'), NONE)
  })
}

function storey(c: Ctx, floor: Floor, buildingPlacement: Ref): Ref {
  const at = localPlacement(c, buildingPlacement, [0, 0, floor.elevation])
  const ref = c.s.add('IFCBUILDINGSTOREY', stepString(c.key(`storey:${floor.id}`)), NONE, stepString(floor.name), NONE, NONE, at, NONE, NONE, enumOf('ELEMENT'), real(floor.elevation))
  const contained: Ref[] = []
  walls(c, floor, at, contained)
  if (contained.length) c.s.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', stepString(c.key(`contains:${floor.id}`)), NONE, NONE, NONE, list(contained), ref)
  const rooms = spaces(c, floor, at)
  if (rooms.length) c.s.add('IFCRELAGGREGATES', stepString(c.key(`rooms:${floor.id}`)), NONE, NONE, NONE, ref, list(rooms))
  return ref
}

function units(s: StepWriter): Ref {
  const u = [
    s.add('IFCSIUNIT', '*', enumOf('LENGTHUNIT'), enumOf('MILLI'), enumOf('METRE')),
    s.add('IFCSIUNIT', '*', enumOf('AREAUNIT'), NONE, enumOf('SQUARE_METRE')),
    s.add('IFCSIUNIT', '*', enumOf('VOLUMEUNIT'), NONE, enumOf('CUBIC_METRE')),
    s.add('IFCSIUNIT', '*', enumOf('PLANEANGLEUNIT'), NONE, enumOf('RADIAN')),
  ]
  return s.add('IFCUNITASSIGNMENT', list(u))
}

export type IfcOptions = { timestamp?: string; fileName?: string }

export function ifcFile(project: Project, options: IfcOptions = {}): string {
  const s = new StepWriter()
  const key = (k: string) => ifcGuid(`${project.id}:${k}`)
  const origin = s.add('IFCCARTESIANPOINT', list([real(0), real(0), real(0)]))
  const up = s.add('IFCDIRECTION', list([real(0), real(0), real(1)]))
  const xAxis = s.add('IFCDIRECTION', list([real(1), real(0), real(0)]))
  const world = s.add('IFCAXIS2PLACEMENT3D', origin, up, xAxis)
  const model = s.add('IFCGEOMETRICREPRESENTATIONCONTEXT', NONE, "'Model'", '3', real(1e-5), world, NONE)
  const body = s.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', "'Body'", "'Model'", '*', '*', '*', '*', model, NONE, enumOf('MODEL_VIEW'), NONE)
  const c: Ctx = { s, key, body, origin, up, xAxis }
  const proj = s.add('IFCPROJECT', stepString(key('project')), NONE, stepString(project.name), NONE, NONE, NONE, NONE, list([model]), units(s))
  const sitePlacement = localPlacement(c, null, [0, 0, 0])
  const site = s.add('IFCSITE', stepString(key('site')), NONE, "'Site'", NONE, NONE, sitePlacement, NONE, NONE, enumOf('ELEMENT'), NONE, NONE, NONE, NONE, NONE)
  const buildingPlacement = localPlacement(c, sitePlacement, [0, 0, 0])
  const building = s.add('IFCBUILDING', stepString(key('building')), NONE, "'Building'", NONE, NONE, buildingPlacement, NONE, NONE, enumOf('ELEMENT'), NONE, NONE, NONE)
  s.add('IFCRELAGGREGATES', stepString(key('project-site')), NONE, NONE, NONE, proj, list([site]))
  s.add('IFCRELAGGREGATES', stepString(key('site-building')), NONE, NONE, NONE, site, list([building]))
  const storeys = [...project.floors].sort((a, b) => a.elevation - b.elevation).map((f) => storey(c, f, buildingPlacement))
  s.add('IFCRELAGGREGATES', stepString(key('building-storeys')), NONE, NONE, NONE, building, list(storeys))
  const stamp = options.timestamp ?? new Date().toISOString().slice(0, 19)
  return s.file(options.fileName ?? 'plan.ifc', stamp, 'IFC4')
}
