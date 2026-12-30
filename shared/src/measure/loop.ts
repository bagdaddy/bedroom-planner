// The measurement loop: which walls (or diagonals) to ask for, in what order, and when to stop.
// Greedy: each next question is the one that leaves the fewest dimensions unsure.
import type { Floor, Wall } from '../model/schema'
import { deriveRooms } from '../rooms/rooms'
import { covarianceAfter, distanceSigma, uncertainty, type Candidate, type Uncertainty } from '../solver/uncertainty'

/** 1σ a dimension must reach, mm (brief: ±10 on walls that carry furniture, ±30 elsewhere). */
export const FURNITURE_TARGET_MM = 10
export const OTHER_TARGET_MM = 30
/** Typed values further than this from a scanned length need a second look. */
export const LIDAR_CONFIRM_MM = 50
/** Rooms with more corners than this are not checked diagonal by diagonal. */
const MAX_ROOM_CORNERS_FOR_DIAGONALS = 12

export type Question =
  | { kind: 'wall'; wallId: string; suggested: number }
  | { kind: 'diagonal'; a: string; b: string; suggested: number }

export type MeasurePlan = {
  /** In the order to ask them. Empty when nothing more is needed (or nothing more would help). */
  questions: Question[]
  /** Wall ids, and diagonals as "a~b", that are not yet within their target. */
  unsure: string[]
}

export function targetSigma(w: Pick<Wall, 'carriesFurniture'>): number {
  return w.carriesFurniture ? FURNITURE_TARGET_MM : OTHER_TARGET_MM
}

export function needsConfirmation(w: Wall, typed: number): boolean {
  return w.length.source === 'lidar' && Math.abs(typed - w.length.value) > LIDAR_CONFIRM_MM
}

type Watched = { key: string; a: string; b: string; target: number }

/** Every wall, plus the diagonals of each room, with the target each must reach. */
function watched(floor: Floor): Watched[] {
  const walls = floor.walls.map((w) => ({ key: w.id, a: w.from, b: w.to, target: targetSigma(w) }))
  const seen = new Set<string>()
  const diagonals: Watched[] = []
  for (const room of deriveRooms(floor)) {
    const ids = room.cornerIds
    if (ids.length < 4 || ids.length > MAX_ROOM_CORNERS_FOR_DIAGONALS) continue
    // a diagonal checks the room's shape, not a furniture wall: the general target applies
    const target = OTHER_TARGET_MM
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 2; j < ids.length; j++) {
        if (i === 0 && j === ids.length - 1) continue
        const [a, b] = [ids[i]!, ids[j]!].sort() as [string, string]
        const key = `${a}~${b}`
        if (seen.has(key)) continue
        seen.add(key)
        diagonals.push({ key, a, b, target })
      }
    }
  }
  return [...walls, ...diagonals]
}

/** Lexicographic: fewer unsure dimensions, then fewer diagonals (walls are easier to measure), then less excess. */
type Score = { unsure: number; diagonals: number; excess: number }

function score(floor: Floor, base: Uncertainty, items: readonly Watched[], chosen: readonly Candidate[]): Score & { keys: string[] } {
  const diagonals = chosen.filter((c) => !('wallId' in c)).length
  const C = covarianceAfter(floor, chosen, base)
  const keys: string[] = []
  let excess = 0
  for (const it of items) {
    const s = distanceSigma(floor, base, it.a, it.b, C)
    if (s > it.target) {
      keys.push(it.key)
      excess += s - it.target
    }
  }
  return { unsure: keys.length, diagonals, excess, keys }
}

const better = (x: Score, y: Score) =>
  x.unsure !== y.unsure ? x.unsure < y.unsure : x.diagonals !== y.diagonals ? x.diagonals < y.diagonals : x.excess < y.excess - 1e-6
/** A new question must settle at least one more dimension, or cut the excess by this much (mm). */
const MIN_GAIN_MM = 1
const gains = (x: Score, y: Score) => x.unsure < y.unsure || (x.unsure === y.unsure && x.excess < y.excess - MIN_GAIN_MM)

function distance(floor: Floor, a: string, b: string): number {
  const pa = floor.corners.find((c) => c.id === a)!
  const pb = floor.corners.find((c) => c.id === b)!
  return Math.hypot(pb.x - pa.x, pb.y - pa.y)
}

/** `skipped` holds wall ids and diagonal keys ("a~b") the user chose not to measure now. */
export function measurePlan(floor: Floor, skipped: ReadonlySet<string> = new Set()): MeasurePlan {
  if (floor.walls.length === 0) return { questions: [], unsure: [] }
  const base = uncertainty(floor)
  const items = watched(floor)
  const measured = new Set(floor.measurements.map((m) => [m.a, m.b].sort().join('~')))
  const pool: { cand: Candidate; question: Question }[] = [
    ...floor.walls
      .filter((w) => !w.length.confirmed && !skipped.has(w.id))
      .map((w) => ({ cand: { wallId: w.id }, question: { kind: 'wall' as const, wallId: w.id, suggested: Math.round(w.length.value) } })),
    ...items
      .filter((it) => it.key.includes('~') && !skipped.has(it.key) && !measured.has(it.key))
      .map((it) => ({ cand: { a: it.a, b: it.b }, question: { kind: 'diagonal' as const, a: it.a, b: it.b, suggested: Math.round(distance(floor, it.a, it.b)) } })),
  ]
  const start = score(floor, base, items, [])
  const chosen: typeof pool = []
  let current: Score = start
  while (current.unsure > 0) {
    let best: { entry: (typeof pool)[number]; s: Score } | null = null
    for (const entry of pool) {
      if (chosen.includes(entry)) continue
      const s = score(floor, base, items, [...chosen.map((c) => c.cand), entry.cand])
      if (!best || better(s, best.s)) best = { entry, s }
    }
    if (!best || !gains(best.s, current)) break
    chosen.push(best.entry)
    current = best.s
  }
  return { questions: chosen.map((c) => c.question), unsure: start.keys }
}

/** Verified: there are walls, and none (and no room diagonal) is still unsure. */
export function isVerified(floor: Floor): boolean {
  return floor.walls.length > 0 && measurePlan(floor).unsure.length === 0
}
