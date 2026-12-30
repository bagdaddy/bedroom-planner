// Corners the user re-drew lose what the solver remembered about them.
import type { Floor } from '../model/schema'
import { dim } from '../model/dim'

/** The user re-drew these walls: their length as drawn is now their current length. */
export function forgetDrawnLength(floor: Floor, wallIds: ReadonlySet<string>): void {
  for (const w of floor.walls) if (wallIds.has(w.id)) delete w.drawnLength
}

/** The user re-drew these corners: forget the solver's drawn angle and snap there. */
export function forgetDrawnAngle(floor: Floor, ids: ReadonlySet<string>): void {
  for (const c of floor.corners) {
    if (!ids.has(c.id)) continue
    delete c.drawn
    delete c.snap
    if (c.angle.confirmed) c.angle = dim(c.angle.value, 'sketch')
  }
}
