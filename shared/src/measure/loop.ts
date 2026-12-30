// The measurement loop: which walls (or diagonals) to ask for, in what order, and when to stop.
// Greedy: each next question is the one that leaves the fewest dimensions unsure.
import type { Floor, Wall } from '../model/schema'
import { deriveRooms } from '../rooms/rooms'
import type { Matrix } from 'ml-matrix'
import { covarianceAfter, distanceGradient, TYPED_SIGMA_MM, uncertainty, type Candidate } from '../solver/uncertainty'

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

/** A watched dimension or a candidate, with its gradient over the corner coordinates. */
type Vec = Float64Array

function matVec(C: Matrix, g: Vec): Vec {
  const out = new Float64Array(g.length)
  for (let i = 0; i < g.length; i++) {
    let s = 0
    for (let j = 0; j < g.length; j++) if (g[j] !== 0) s += C.get(i, j) * g[j]!
    out[i] = s
  }
  return out
}

const dot = (a: Vec, b: Vec) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!
  return s
}

/** The plan's state for one covariance: each watched item's variance and C·h, ready for scoring. */
type State = { C: Matrix; variance: number[]; Ch: Vec[] }

function stateOf(C: Matrix, grads: readonly Vec[]): State {
  const Ch = grads.map((h) => matVec(C, h))
  return { C, Ch, variance: grads.map((h, i) => Math.max(0, dot(h, Ch[i]!))) }
}

function scoreVariances(items: readonly Watched[], variance: (i: number) => number, diagonals: number): Score & { keys: string[] } {
  const keys: string[] = []
  let excess = 0
  items.forEach((it, i) => {
    const s = Math.sqrt(Math.max(0, variance(i)))
    if (s > it.target) {
      keys.push(it.key)
      excess += s - it.target
    }
  })
  return { unsure: keys.length, diagonals, excess, keys }
}

/**
 * Score after also measuring the candidate with gradient g (typed, variance σ²): one exact
 * Sherman–Morrison step from the current covariance, hᵀC'h = hᵀCh − (hᵀCg)² / (σ² + gᵀCg).
 * Only ever one step: after a question is chosen the covariance is inverted afresh.
 */
function scoreWith(items: readonly Watched[], grads: readonly Vec[], st: State, g: Vec, diagonals: number): Score & { keys: string[] } {
  const Cg = matVec(st.C, g)
  const denom = TYPED_SIGMA_MM * TYPED_SIGMA_MM + Math.max(0, dot(g, Cg))
  return scoreVariances(items, (i) => st.variance[i]! - dot(grads[i]!, Cg) ** 2 / denom, diagonals)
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
  const grads = items.map((it) => distanceGradient(base.problem, floor, it.a, it.b))
  const measured = new Set(floor.measurements.map((m) => [m.a, m.b].sort().join('~')))
  const pool: { cand: Candidate; question: Question; g: Vec }[] = [
    ...floor.walls
      .filter((w) => !w.length.confirmed && !skipped.has(w.id))
      .map((w) => ({ cand: { wallId: w.id }, question: { kind: 'wall' as const, wallId: w.id, suggested: Math.round(w.length.value) }, g: distanceGradient(base.problem, floor, w.from, w.to) })),
    ...items
      .filter((it) => it.key.includes('~') && !skipped.has(it.key) && !measured.has(it.key))
      .map((it) => ({ cand: { a: it.a, b: it.b }, question: { kind: 'diagonal' as const, a: it.a, b: it.b, suggested: Math.round(distance(floor, it.a, it.b)) }, g: distanceGradient(base.problem, floor, it.a, it.b) })),
  ]
  let st = stateOf(base.covariance, grads)
  const start = scoreVariances(items, (i) => st.variance[i]!, 0)
  const doubts = doubted(floor)
  // doubted values come first, whatever the rest implies; skipping them leaves them unsure
  const asked = doubts.filter((k) => !skipped.has(k)).flatMap((k): Question[] => {
    const w = floor.walls.find((x) => x.id === k)
    if (w) return [{ kind: 'wall', wallId: w.id, suggested: Math.round(w.length.value) }]
    const [a, b] = k.split('~') as [string, string]
    return [{ kind: 'diagonal', a, b, suggested: Math.round(distance(floor, a, b)) }]
  })
  const chosen: typeof pool = []
  let current: Score = start
  while (current.unsure > 0) {
    let best: { entry: (typeof pool)[number]; s: Score } | null = null
    const diagonals = chosen.filter((c) => !('wallId' in c.cand)).length
    for (const entry of pool) {
      if (chosen.includes(entry)) continue
      const s = scoreWith(items, grads, st, entry.g, diagonals + ('wallId' in entry.cand ? 0 : 1))
      if (!best || better(s, best.s)) best = { entry, s }
    }
    if (!best || !gains(best.s, current)) break
    chosen.push(best.entry)
    // re-invert from the information matrix, so one-step updates never pile up rounding
    st = stateOf(covarianceAfter(floor, chosen.map((c) => c.cand), base), grads)
    current = scoreVariances(items, (i) => st.variance[i]!, diagonals + ('wallId' in best.entry.cand ? 0 : 1))
  }
  const isAsked = (q: Question) => asked.some((x) => questionKeyOf(x) === questionKeyOf(q))
  return {
    questions: [...asked, ...chosen.map((c) => c.question).filter((q) => !isAsked(q))],
    unsure: [...new Set([...doubts, ...start.keys])],
  }
}

function questionKeyOf(q: Question): string {
  return q.kind === 'wall' ? q.wallId : [q.a, q.b].sort().join('~')
}

/**
 * Values that must be measured whatever the rest implies: doubted values that still exist (a wall
 * id, or a diagonal between two corners), and furniture walls not yet typed or laser-measured
 * (I4-3: a furniture wall is never trusted to inference).
 */
function doubted(floor: Floor): string[] {
  const corners = new Set(floor.corners.map((c) => c.id))
  const doubts = floor.recheck.filter((k) => (k.includes('~') ? k.split('~').every((c) => corners.has(c)) : floor.walls.some((w) => w.id === k)))
  const furniture = floor.walls.filter((w) => w.carriesFurniture && !w.length.confirmed).map((w) => w.id)
  return [...new Set([...doubts, ...furniture])]
}

/** Wall ids and diagonal keys not yet within their target: one uncertainty pass, no planning. */
export function unsureDimensions(floor: Floor): string[] {
  if (floor.walls.length === 0) return []
  const base = uncertainty(floor)
  const items = watched(floor)
  const st = stateOf(base.covariance, items.map((it) => distanceGradient(base.problem, floor, it.a, it.b)))
  return [...new Set([...doubted(floor), ...scoreVariances(items, (i) => st.variance[i]!, 0).keys])]
}

/** Verified: there are walls, and none (and no room diagonal) is still unsure. */
export function isVerified(floor: Floor): boolean {
  return floor.walls.length > 0 && unsureDimensions(floor).length === 0
}
