// Floors in height order, and what a new floor on top starts with.
import type { Floor, Project } from '@designi/shared'

export function byElevation(project: Project): Floor[] {
  return [...project.floors].sort((a, b) => a.elevation - b.elevation)
}

/** The floor right below this one, if any. */
export function floorBelow(project: Project, floorId: string): Floor | null {
  const order = byElevation(project)
  const i = order.findIndex((f) => f.id === floorId)
  return i > 0 ? order[i - 1]! : null
}

/** A new floor sits on the top one: its elevation is the top floor's plus wall height and slab. */
export function nextFloor(project: Project, id: string) {
  const top = byElevation(project).at(-1)!
  return {
    id,
    name: `Floor ${project.floors.length + 1}`,
    elevation: top.elevation + top.wallHeight + top.slabThickness,
    wallHeight: top.wallHeight,
    slabThickness: top.slabThickness,
  }
}
