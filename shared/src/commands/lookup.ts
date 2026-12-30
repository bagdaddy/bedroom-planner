// Find things by id inside a project or an Immer draft of one.
import type { Corner, Floor, Measurement, Opening, Project, Wall } from '../model/schema'

export class CommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommandError'
  }
}

export function floorById(p: Project, id: string): Floor {
  const f = p.floors.find((x) => x.id === id)
  if (!f) throw new CommandError(`floor "${id}" not found`)
  return f
}

export function cornerById(p: Project, id: string): { floor: Floor; corner: Corner } {
  for (const floor of p.floors) {
    const corner = floor.corners.find((c) => c.id === id)
    if (corner) return { floor, corner }
  }
  throw new CommandError(`corner "${id}" not found`)
}

export function wallById(p: Project, id: string): { floor: Floor; wall: Wall } {
  for (const floor of p.floors) {
    const wall = floor.walls.find((w) => w.id === id)
    if (wall) return { floor, wall }
  }
  throw new CommandError(`wall "${id}" not found`)
}

export function openingById(p: Project, id: string): { floor: Floor; wall: Wall; opening: Opening } {
  for (const floor of p.floors) {
    for (const wall of floor.walls) {
      const opening = wall.openings.find((o) => o.id === id)
      if (opening) return { floor, wall, opening }
    }
  }
  throw new CommandError(`opening "${id}" not found`)
}

export function cornerOf(floor: Floor, id: string): Corner {
  const c = floor.corners.find((x) => x.id === id)
  if (!c) throw new CommandError(`corner "${id}" not found on floor ${floor.id}`)
  return c
}

export function measurementById(p: Project, id: string): { floor: Floor; measurement: Measurement } {
  for (const floor of p.floors) {
    const measurement = floor.measurements.find((m) => m.id === id)
    if (measurement) return { floor, measurement }
  }
  throw new CommandError(`measurement "${id}" not found`)
}
