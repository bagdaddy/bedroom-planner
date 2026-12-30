// applyCommand: the only way to get a changed Project. Pure: returns a new, deep-frozen project
// (Immer structural sharing) or an error, and never touches its input.
import { produce } from 'immer'
import type { Project, Wall, Floor } from '../model/schema'
import { dim } from '../model/dim'
import { validateProject } from '../model/validate'
import { derivedDim, followWall, startFromWallStart } from '../model/openings'
import { dist, projectOnSegment } from '../geometry/vec'
import type { Command } from './types'
import { solveFloor } from '../solver/solve'
import { mergeWalls } from './merge'
import { alignFloor, deleteFloor, setFloor, setReferencePoint } from './floors'
import { carryRoomHeights } from '../rooms/heights'
import { deriveRooms } from '../rooms/rooms'
import { forgetDrawnAngle, forgetDrawnLength } from './drawn'
import { CommandError, cornerById, cornerOf, floorById, measurementById, openingById, wallById } from './lookup'

export type ApplyResult = { ok: true; project: Project } | { ok: false; error: string }

const DEFAULT_THICKNESS_MM = 100
const DEFAULT_WALL_HEIGHT_MM = 2700
const DEFAULT_SLAB_MM = 200
/** A split point must lie this close to the wall. */
const ON_WALL_MM = 1

export function applyCommand(project: Project, cmd: Command): ApplyResult {
  try {
    const next = cmd.type === 'batch' ? applyBatch(project, cmd.commands) : withRoomHeightsCarried(project, produce(project, (draft) => run(draft, cmd)))
    if (next === project) return { ok: true, project }
    const check = validateProject(next)
    if (!check.ok) {
      return { ok: false, error: check.issues.map((i) => `[${i.rule}] ${i.message}`).join('; ') }
    }
    return { ok: true, project: next }
  } catch (error) {
    if (error instanceof CommandError) return { ok: false, error: error.message }
    throw error
  }
}

/** When walls change on a floor with room-height overrides, carry the overrides to the new room ids. */
function withRoomHeightsCarried(before: Project, after: Project): Project {
  if (after === before) return after
  const changed = after.floors.filter((f) => {
    const old = before.floors.find((o) => o.id === f.id)
    return old !== undefined && old.walls !== f.walls && Object.keys(old.roomHeights).length > 0
  })
  if (changed.length === 0) return after
  return produce(after, (draft) => {
    for (const f of changed) {
      const old = before.floors.find((o) => o.id === f.id)!
      draft.floors.find((d) => d.id === f.id)!.roomHeights = carryRoomHeights(old, f)
    }
  })
}

function applyBatch(project: Project, commands: readonly Command[]): Project {
  let current = project
  for (const c of commands) {
    const r = applyCommand(current, c)
    if (!r.ok) throw new CommandError(r.error)
    current = r.project
  }
  return current
}

function wallLength(floor: Floor, wall: Wall): number {
  return dist(cornerOf(floor, wall.from), cornerOf(floor, wall.to))
}

function run(p: Project, cmd: Exclude<Command, { type: 'batch' }>): void {
  switch (cmd.type) {
    case 'renameProject':
      p.name = cmd.name
      return
    case 'addFloor':
      p.floors.push({
        id: cmd.floor.id,
        name: cmd.floor.name,
        elevation: cmd.floor.elevation,
        wallHeight: cmd.floor.wallHeight ?? DEFAULT_WALL_HEIGHT_MM,
        slabThickness: cmd.floor.slabThickness ?? DEFAULT_SLAB_MM,
        referencePoint: null,
        corners: [],
        walls: [],
        roomHeights: {},
        measurements: [],
        anchorCornerIds: [], recheck: [],
      })
      return
    case 'setFloor':
      return setFloor(p, cmd.floorId, cmd.patch)
    case 'deleteFloor':
      return deleteFloor(p, cmd.floorId)
    case 'setReferencePoint':
      return setReferencePoint(p, cmd.floorId, cmd.x, cmd.y)
    case 'alignFloor':
      return alignFloor(p, cmd.floorId, cmd.toFloorId)
    case 'setWallHeight':
      floorById(p, cmd.floorId).wallHeight = cmd.value
      return
    case 'setRoomHeight': {
      const f = floorById(p, cmd.floorId)
      if (cmd.value !== null && !deriveRooms(f).some((r) => r.id === cmd.roomId)) throw new CommandError(`there is no room ${cmd.roomId} on ${f.name}`)
      if (cmd.value === null) delete f.roomHeights[cmd.roomId]
      else f.roomHeights[cmd.roomId] = cmd.value
      return
    }
    case 'addCorner':
      floorById(p, cmd.floorId).corners.push({ ...cmd.corner, angle: dim(90, cmd.source ?? 'sketch') })
      return
    case 'moveCorner':
      return moveCorner(p, cmd.cornerId, cmd.x, cmd.y)
    case 'deleteCorner': {
      const { floor } = cornerById(p, cmd.cornerId)
      const neighbours = new Set(floor.walls.flatMap((w) => (w.from === cmd.cornerId ? [w.to] : w.to === cmd.cornerId ? [w.from] : [])))
      forgetDrawnAngle(floor, neighbours)
      floor.walls = floor.walls.filter((w) => w.from !== cmd.cornerId && w.to !== cmd.cornerId)
      floor.corners = floor.corners.filter((c) => c.id !== cmd.cornerId)
      floor.measurements = floor.measurements.filter((m) => m.a !== cmd.cornerId && m.b !== cmd.cornerId)
      floor.anchorCornerIds = floor.anchorCornerIds.filter((a) => a !== cmd.cornerId)
      pruneRecheck(floor)
      return
    }
    case 'addWall': {
      const floor = floorById(p, cmd.floorId)
      const source = cmd.source ?? 'sketch'
      const a = cornerOf(floor, cmd.wall.from)
      const b = cornerOf(floor, cmd.wall.to)
      forgetDrawnAngle(floor, new Set([cmd.wall.from, cmd.wall.to]))
      floor.walls.push({
        id: cmd.wall.id,
        from: cmd.wall.from,
        to: cmd.wall.to,
        length: dim(dist(a, b), source),
        thickness: dim(cmd.wall.thickness ?? DEFAULT_THICKNESS_MM, source),
        carriesFurniture: false,
        openings: [],
      })
      return
    }
    case 'deleteWall': {
      const { floor, wall } = wallById(p, cmd.wallId)
      forgetDrawnAngle(floor, new Set([wall.from, wall.to]))
      floor.walls = floor.walls.filter((w) => w.id !== cmd.wallId)
      pruneRecheck(floor)
      return
    }
    case 'splitWall':
      return splitWall(p, cmd)
    case 'setLength': {
      const { wall } = wallById(p, cmd.wallId)
      const old = wall.length.value
      wall.length = dim(cmd.value, cmd.source)
      wall.openings = wall.openings.map((o) => followWall(o, old, cmd.value))
      floorOfWall(p, cmd.wallId).recheck = floorOfWall(p, cmd.wallId).recheck.filter((k) => k !== cmd.wallId)
      return
    }
    case 'clearLength': {
      const { floor, wall } = wallById(p, cmd.wallId)
      wall.length = dim(wall.length.value, 'sketch')
      if (!floor.recheck.includes(wall.id)) floor.recheck.push(wall.id)
      return
    }
    case 'setThickness':
      wallById(p, cmd.wallId).wall.thickness = dim(cmd.value, cmd.source)
      return
    case 'setCarriesFurniture':
      wallById(p, cmd.wallId).wall.carriesFurniture = cmd.value
      return
    case 'addOpening': {
      const { wall } = wallById(p, cmd.wallId)
      wall.openings.push(cmd.opening)
      return refuseOverlap(wall, cmd.opening.id)
    }
    case 'updateOpening': {
      const { wall, opening } = openingById(p, cmd.openingId)
      Object.assign(opening, cmd.patch)
      return refuseOverlap(wall, opening.id)
    }
    case 'setOpeningOffset': {
      const { wall, opening } = openingById(p, cmd.openingId)
      opening.offset = dim(cmd.value, cmd.source)
      if (cmd.anchorCorner !== undefined) opening.anchorCorner = cmd.anchorCorner
      return refuseOverlap(wall, opening.id)
    }
    case 'setOpeningWidth': {
      const { wall, opening } = openingById(p, cmd.openingId)
      opening.width = dim(cmd.value, cmd.source)
      return refuseOverlap(wall, opening.id)
    }
    case 'addMeasurement': {
      const { value, source, ...rest } = cmd.measurement
      const floor = floorById(p, cmd.floorId)
      floor.measurements.push({ ...rest, value: dim(value, source) })
      floor.recheck = floor.recheck.filter((k) => k !== diagonalKey(rest.a, rest.b))
      return
    }
    case 'setMeasurement':
      measurementById(p, cmd.measurementId).measurement.value = dim(cmd.value, cmd.source)
      return
    case 'doubtMeasurement': {
      const { floor, measurement } = measurementById(p, cmd.measurementId)
      floor.measurements = floor.measurements.filter((m) => m.id !== cmd.measurementId)
      const key = diagonalKey(measurement.a, measurement.b)
      if (!floor.recheck.includes(key)) floor.recheck.push(key)
      return
    }
    case 'deleteMeasurement': {
      const { floor } = measurementById(p, cmd.measurementId)
      floor.measurements = floor.measurements.filter((m) => m.id !== cmd.measurementId)
      return
    }
    case 'setAnchor': {
      const floor = floorById(p, cmd.floorId)
      floor.anchorCornerIds = cmd.cornerId === null ? [] : [cmd.cornerId, ...floor.anchorCornerIds.filter((a) => a !== cmd.cornerId)]
      return
    }
    case 'snapOff': {
      const { corner } = cornerById(p, cmd.cornerId)
      corner.snapOff = true
      delete corner.snap
      return
    }
    case 'snapOn':
      delete cornerById(p, cmd.cornerId).corner.snapOff
      return
    case 'mergeWalls':
      return mergeWalls(p, cmd.cornerId)
    case 'solveFloor': {
      const index = p.floors.findIndex((f) => f.id === cmd.floorId)
      if (index < 0) throw new CommandError(`floor "${cmd.floorId}" not found`)
      const result = solveFloor(p.floors[index]!)
      if (!result.ok) throw new CommandError(result.contradiction.message)
      p.floors[index] = result.floor
      return
    }
    case 'deleteOpening': {
      const { wall } = openingById(p, cmd.openingId)
      wall.openings = wall.openings.filter((o) => o.id !== cmd.openingId)
      return
    }
  }
}

function moveCorner(p: Project, cornerId: string, x: number, y: number): void {
  const { floor, corner } = cornerById(p, cornerId)
  corner.x = x
  corner.y = y
  const touched = new Set([cornerId])
  for (const w of floor.walls) {
    if (w.from === cornerId) touched.add(w.to)
    if (w.to === cornerId) touched.add(w.from)
  }
  forgetDrawnAngle(floor, touched)
  forgetDrawnLength(floor, new Set(floor.walls.filter((w) => w.from === cornerId || w.to === cornerId).map((w) => w.id)))
  for (const wall of floor.walls) {
    if (wall.from !== cornerId && wall.to !== cornerId) continue
    const old = wall.length.value
    const next = wallLength(floor, wall)
    // a drag that changes a measured length beyond its tolerance: the measurement no longer
    // describes the wall, so it is to be measured again (like "Measure it again")
    if (wall.length.confirmed && Math.abs(next - old) <= wall.length.toleranceMm) continue
    if (wall.length.confirmed && !floor.recheck.includes(wall.id)) floor.recheck.push(wall.id)
    wall.length = dim(next, wall.length.confirmed ? 'sketch' : wall.length.source)
    wall.openings = wall.openings.map((o) => followWall(o, old, next))
  }
  doubtStretchedMeasurements(floor, cornerId)
}

/**
 * Placing or resizing an opening may not make it overlap another on its wall (touching is fine).
 * Only checked here: a measured wall length that squeezes sketched openings together must not be
 * refused, and the 3D model clips any overlap that leaves (model3d/walls.ts).
 */
function refuseOverlap(wall: Wall, openingId: string): void {
  const moved = wall.openings.find((o) => o.id === openingId)!
  const s0 = startFromWallStart(wall, moved)
  const s1 = s0 + moved.width.value
  const hit = wall.openings.find((o) => {
    if (o.id === openingId) return false
    const t0 = startFromWallStart(wall, o)
    return t0 < s1 - OVERLAP_EPS_MM && t0 + o.width.value > s0 + OVERLAP_EPS_MM
  })
  if (hit) throw new CommandError(`${moved.kind} would overlap ${hit.kind} ${hit.id} on this wall`)
}

const OVERLAP_EPS_MM = 1e-6

/** Measured diagonals from a moved corner that no longer fit become values to measure again. */
function doubtStretchedMeasurements(floor: Floor, cornerId: string): void {
  const stretched = floor.measurements.filter((m) => {
    if (m.a !== cornerId && m.b !== cornerId) return false
    const a = cornerOf(floor, m.a)
    const b = cornerOf(floor, m.b)
    return Math.abs(dist(a, b) - m.value.value) > m.value.toleranceMm
  })
  floor.measurements = floor.measurements.filter((m) => !stretched.includes(m))
  for (const m of stretched) {
    const key = diagonalKey(m.a, m.b)
    if (!floor.recheck.includes(key)) floor.recheck.push(key)
  }
}

function splitWall(p: Project, cmd: Extract<Command, { type: 'splitWall' }>): void {
  const { floor, wall } = wallById(p, cmd.wallId)
  const a = cornerOf(floor, wall.from)
  const b = cornerOf(floor, wall.to)
  const hit = projectOnSegment(cmd.at, a, b)
  if (hit.distance > ON_WALL_MM || hit.t <= 0 || hit.t >= 1) {
    throw new CommandError(`point (${cmd.at.x}, ${cmd.at.y}) is not on wall ${wall.id}`)
  }
  const total = wall.length.value
  const cut = total * hit.t
  const firstOpenings = []
  const secondOpenings = []
  for (const o of wall.openings) {
    const start = startFromWallStart(wall, o)
    const end = start + o.width.value
    if (end <= cut) {
      firstOpenings.push(o.anchorCorner === wall.from ? o : { ...o, anchorCorner: cmd.newCornerId, offset: derivedDim(o.offset, cut - end) })
    } else if (start >= cut) {
      secondOpenings.push(o.anchorCorner === wall.to ? o : { ...o, anchorCorner: cmd.newCornerId, offset: derivedDim(o.offset, start - cut) })
    } else {
      throw new CommandError(`cannot split wall ${wall.id} through opening ${o.id}`)
    }
  }
  const halfSource = wall.length.confirmed ? 'sketch' : wall.length.source
  floor.corners.push({ id: cmd.newCornerId, x: cmd.at.x, y: cmd.at.y, angle: dim(180, halfSource) })
  const oldTo = wall.to
  wall.to = cmd.newCornerId
  wall.length = dim(cut, halfSource)
  wall.openings = firstOpenings
  delete wall.drawnLength
  forgetDrawnAngle(floor, new Set([wall.from, oldTo]))
  floor.walls.push({
    id: cmd.newWallId,
    from: cmd.newCornerId,
    to: oldTo,
    length: dim(total - cut, halfSource),
    thickness: wall.thickness,
    carriesFurniture: wall.carriesFurniture,
    openings: secondOpenings,
  })
}

/** The recheck key of a diagonal between two corners. */
export function diagonalKey(a: string, b: string): string {
  return [a, b].sort().join('~')
}

/** Drop doubts about walls or corners that no longer exist. */
function pruneRecheck(floor: Floor): void {
  const walls = new Set(floor.walls.map((w) => w.id))
  const corners = new Set(floor.corners.map((c) => c.id))
  floor.recheck = floor.recheck.filter((k) => (k.includes('~') ? k.split('~').every((c) => corners.has(c)) : walls.has(k)))
}

function floorOfWall(p: Project, wallId: string): Floor {
  return wallById(p, wallId).floor
}
