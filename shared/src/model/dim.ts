// Starting confidence and tolerance per source (brief section 5).
import type { Dim, Source } from './schema'

/** Higher wins when two sources disagree about the same wall. */
export const SOURCE_RANK: Readonly<Record<Source, number>> = {
  sketch: 0,
  photo: 1,
  lidar: 2,
  file: 3,
  typed: 4,
  laser: 5,
}

type SourceDefaults = { confidence: number; toleranceMm: (value: number) => number; confirmed: boolean }

/** A sketch has no trusted size: tolerance is a quarter of the value, at least a metre. */
const SKETCH_MIN_TOLERANCE_MM = 1000

const DEFAULTS: Readonly<Record<Source, SourceDefaults>> = {
  laser: { confidence: 1, toleranceMm: () => 2, confirmed: true },
  typed: { confidence: 1, toleranceMm: () => 5, confirmed: true },
  file: { confidence: 0.9, toleranceMm: () => 10, confirmed: false },
  lidar: { confidence: 0.75, toleranceMm: () => 30, confirmed: false },
  photo: { confidence: 0.5, toleranceMm: () => 100, confirmed: false },
  sketch: { confidence: 0, toleranceMm: (v) => Math.max(SKETCH_MIN_TOLERANCE_MM, Math.abs(v) * 0.25), confirmed: false },
}

/** Angle tolerances are carried in the same field, read as degrees for angle dims. */
export function dim(value: number, source: Source): Dim {
  const d = DEFAULTS[source]
  return { value, source, confidence: d.confidence, toleranceMm: d.toleranceMm(value), confirmed: d.confirmed }
}

/** The dim after the user types a value for it. */
export function measured(_previous: Dim, value: number, source: 'typed' | 'laser' = 'typed'): Dim {
  return dim(value, source)
}

export function isFinal(d: Dim): boolean {
  return d.confirmed
}
