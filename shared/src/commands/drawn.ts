// Corners the user re-drew lose what the solver remembered about them.
import type { Floor } from '../model/schema'
import { dim } from '../model/dim'

/** The user re-drew these corners: forget the solver's drawn angle and snap there. */
export function forgetDrawnAngle(floor: Floor, ids: ReadonlySet<string>): void {
  for (const c of floor.corners) {
    if (!ids.has(c.id)) continue
    delete c.drawnAngle
    delete c.snap
    if (c.angle.confirmed) c.angle = dim(c.angle.value, 'sketch')
  }
}
