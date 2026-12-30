// Floor commands (W2-1): rename and raise floors, mark the reference point, and align one floor
// onto another by moving it so the two reference points coincide. Mutate a draft (inside produce).
import type { Project } from '../model/schema'
import { CommandError, floorById } from './lookup'

export type FloorPatch = { name?: string; elevation?: number; slabThickness?: number }

export function setFloor(p: Project, floorId: string, patch: FloorPatch): void {
  const floor = floorById(p, floorId)
  if (patch.name !== undefined) {
    if (patch.name.trim() === '') throw new CommandError('a floor needs a name')
    floor.name = patch.name.trim()
  }
  if (patch.elevation !== undefined) floor.elevation = patch.elevation
  if (patch.slabThickness !== undefined) {
    if (!(patch.slabThickness >= 0)) throw new CommandError(`slab thickness cannot be negative, got ${patch.slabThickness}`)
    floor.slabThickness = patch.slabThickness
  }
}

export function setReferencePoint(p: Project, floorId: string, x: number, y: number): void {
  floorById(p, floorId).referencePoint = { x, y }
}

/** Move every corner of `floorId` so its reference point lands on `toFloorId`'s. */
export function alignFloor(p: Project, floorId: string, toFloorId: string): void {
  if (floorId === toFloorId) throw new CommandError('a floor cannot be aligned to itself')
  const floor = floorById(p, floorId)
  const target = floorById(p, toFloorId)
  for (const f of [floor, target]) {
    if (!f.referencePoint) throw new CommandError(`set a reference point on ${f.name} first: select the same corner on both floors`)
  }
  const to = target.referencePoint!
  const from = floor.referencePoint!
  const dx = to.x - from.x
  const dy = to.y - from.y
  for (const c of floor.corners) {
    c.x += dx
    c.y += dy
  }
  floor.referencePoint = { ...to }
}

export function deleteFloor(p: Project, floorId: string): void {
  floorById(p, floorId)
  if (p.floors.length === 1) throw new CommandError('the last floor cannot be deleted')
  p.floors = p.floors.filter((f) => f.id !== floorId)
}
