// The floor plan model (brief section 5). Units are millimetres; angles in degrees.
// Rooms are derived from walls (see rooms/), never stored.
import { z } from 'zod'

export const SOURCES = ['sketch', 'photo', 'file', 'lidar', 'typed', 'laser'] as const
export const SourceSchema = z.enum(SOURCES)
export type Source = z.infer<typeof SourceSchema>

const finite = z.number().refine(Number.isFinite, { message: 'must be a finite number' })

export const DimSchema = z.object({
  /** mm, or degrees for angles */
  value: finite,
  source: SourceSchema,
  /** 0..1 */
  confidence: z.number().min(0).max(1),
  toleranceMm: z.number().min(0).refine(Number.isFinite, { message: 'must be a finite number' }),
  /** true once typed or laser-measured */
  confirmed: z.boolean(),
})
export type Dim = z.infer<typeof DimSchema>

const id = z.string().min(1)

export const CornerSchema = z.object({
  id,
  x: finite,
  y: finite,
  angle: DimSchema,
  /** Set when the solver snapped this corner (two-wall corners only): the target angle and the angle as drawn. */
  snap: z.object({ to: finite, drawn: finite }).optional(),
  /** The user kept the drawn angle: never snap this corner. */
  snapOff: z.literal(true).optional(),
  /**
   * Angles as first drawn between pairs of walls here (CCW from wall a to wall b), set by the
   * solver once per pair. Soft angles and snap checks aim at them, so repeated solves never drift.
   */
  drawn: z.array(z.object({ a: id, b: id, deg: finite })).optional(),
})
export type Corner = z.infer<typeof CornerSchema>

export const OPENING_KINDS = ['door', 'window', 'gap'] as const
export const OpeningSchema = z.object({
  id,
  kind: z.enum(OPENING_KINDS),
  /** Which end of the wall the offset is measured from. */
  anchorCorner: id,
  offset: DimSchema,
  width: DimSchema,
  sill: finite.pipe(z.number().min(0)),
  head: finite,
})
export type Opening = z.infer<typeof OpeningSchema>

export const WallSchema = z.object({
  /** Stable for the life of the project. */
  id,
  from: id,
  to: id,
  length: DimSchema,
  thickness: DimSchema,
  carriesFurniture: z.boolean(),
  openings: z.array(OpeningSchema),
  /** Unconfirmed walls: the length as first drawn, set by the solver once; its soft target. */
  drawnLength: finite.optional(),
})
export type Wall = z.infer<typeof WallSchema>

/** A corner-to-corner distance that is not a wall, e.g. a diagonal. */
export const MeasurementSchema = z.object({
  id,
  a: id,
  b: id,
  value: DimSchema,
})
export type Measurement = z.infer<typeof MeasurementSchema>

export const FloorSchema = z.object({
  id,
  name: z.string(),
  elevation: finite,
  wallHeight: finite,
  slabThickness: finite.pipe(z.number().min(0)),
  /** Aligns floors: all floors share one origin. */
  /** The point (a stairwell corner) floors line up on; null until the user picks one. */
  referencePoint: z.object({ x: finite, y: finite }).nullable(),
  corners: z.array(CornerSchema),
  walls: z.array(WallSchema),
  /** Optional per-room height override, keyed by derived room id. */
  roomHeights: z.record(z.string(), finite),
  measurements: z.array(MeasurementSchema).default([]),
  /** Per separate group of walls, the corner it grows away from; set by the solver at its first measurement. */
  anchorCornerIds: z.array(id).default([]),
  /**
   * Values the user doubted after a contradiction, to measure again: wall ids, and diagonals as
   * "a~b" (corner ids sorted). They count as unsure until measured, even if the rest implies them.
   */
  recheck: z.array(z.string()).default([]),
})
export type Floor = z.infer<typeof FloorSchema>

export const ProjectSchema = z.object({
  id,
  name: z.string(),
  startedFrom: SourceSchema,
  floors: z.array(FloorSchema),
})
export type Project = z.infer<typeof ProjectSchema>
