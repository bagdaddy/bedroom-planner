// How openings follow their wall when its length changes (brief section 6, "Doors and windows").
import type { Dim, Opening, Wall } from './schema'
import { dim } from './dim'

/** Distance from the wall's `from` corner to the near edge of the opening. */
export function startFromWallStart(wall: Pick<Wall, 'from' | 'length'>, o: Opening): number {
  return o.anchorCorner === wall.from ? o.offset.value : wall.length.value - o.offset.value - o.width.value
}

/** A dim whose value was derived from others: keeps its source unless that source claimed a measurement. */
export function derivedDim(d: Dim, value: number): Dim {
  return d.confirmed ? { ...dim(value, 'sketch') } : { ...d, value }
}

/**
 * The opening after its wall changes from oldLength to newLength.
 * - Width never stretches.
 * - A typed or laser offset is pinned to its corner.
 * - A sketched offset keeps its proportion along the wall.
 * - Any other source keeps its distance from its anchor corner.
 * Unpinned openings are clamped to stay inside the wall.
 */
export function followWall(o: Opening, oldLength: number, newLength: number): Opening {
  if (oldLength === newLength || o.offset.confirmed) return o
  const proportional = o.offset.source === 'sketch' && oldLength > 0
  const wanted = proportional ? (o.offset.value / oldLength) * newLength : o.offset.value
  const clamped = Math.max(0, Math.min(wanted, newLength - o.width.value))
  return clamped === o.offset.value ? o : { ...o, offset: { ...o.offset, value: clamped } }
}
