// Least-squares terms over corner positions. Each term is a residual r(x) with a σ; the solve
// minimises Σ (r/σ)². Residuals are in mm (lengths) or radians (angles).
import type { Floor } from '../model/schema'
import { dim } from '../model/dim'
import { anchorOf, anglePairs, components, otherEnd, snapTarget, wallsAt, type AnglePair } from './structure'
import { heading } from '../geometry/vec'

const DEG = Math.PI / 180

/** σ of snapped or typed angles: near-exact, in the solve and for uncertainty. */
export const HARD_ANGLE_SIGMA_RAD = 0.005 * DEG
/** σ of a snapped corner that a cause search has set free. */
export const FREE_ANGLE_SIGMA_RAD = 30 * DEG
/** How well an unsnapped, untyped angle is known: a hand-drawn angle is rough, a scanned one less so. */
export const ROUGH_ANGLE_SIGMA_RAD = 5 * DEG
export const SCANNED_ANGLE_SIGMA_RAD = 1 * DEG
/** A snapped or typed angle off by more than this is a contradiction. */
export const ANGLE_THRESHOLD_RAD = 0.5 * DEG

export type Grad = { i: number; v: number }[]

export type TermKind = 'length' | 'measurement' | 'angle' | 'heading'

export type Term = {
  id: string
  kind: TermKind
  /** wall, measurement or corner id the term is about */
  ref: string
  /** σ in the solve. Hard terms weigh at their tolerance, the scale contradictions are defined on (threshold = 2σ). */
  sigma: number
  /** σ for uncertainty: confirmed lengths at their tolerance, snapped angles stay near-exact. */
  sigmaInfo: number
  /** Hard terms are checked against `threshold` after the solve. */
  hard: boolean
  threshold: number
  residual: (x: Float64Array) => number
  grad: (x: Float64Array) => Grad
}

export type Problem = {
  terms: Term[]
  /** Corner ids that are unknowns, in variable order (x at 2i, y at 2i+1). */
  vars: string[]
  /** Starting values. */
  x0: Float64Array
  /** Corners held fixed (anchors and wall-less corners). */
  fixed: ReadonlyMap<string, { x: number; y: number }>
  pairs: AnglePair[]
  anchors: string[]
}

export type BuildOptions = {
  /** Term ids to leave out (a cause search dropping one measurement). */
  drop?: ReadonlySet<string>
  /** Corners whose snapped/typed angles are set free (a cause search). */
  free?: ReadonlySet<string>
}

const wrap = (a: number) => {
  let r = a % (2 * Math.PI)
  if (r <= -Math.PI) r += 2 * Math.PI
  if (r > Math.PI) r -= 2 * Math.PI
  return r
}

export function buildProblem(floor: Floor, opts: BuildOptions = {}): Problem {
  const drop = opts.drop ?? new Set<string>()
  const free = opts.free ?? new Set<string>()
  const comps = components(floor)
  const anchors = comps.map((c) => anchorOf(floor, c))
  const inGraph = new Set(comps.flat())
  const anchorSet = new Set(anchors)
  const vars = floor.corners.filter((c) => inGraph.has(c.id) && !anchorSet.has(c.id)).map((c) => c.id)
  const index = new Map(vars.map((id, i) => [id, i]))
  const fixed = new Map(floor.corners.filter((c) => !index.has(c.id)).map((c) => [c.id, { x: c.x, y: c.y }]))
  const x0 = new Float64Array(vars.length * 2)
  vars.forEach((id, i) => {
    const c = floor.corners.find((k) => k.id === id)!
    x0[2 * i] = c.x
    x0[2 * i + 1] = c.y
  })

  const P = (id: string, x: Float64Array) => {
    const i = index.get(id)
    return i === undefined ? fixed.get(id)! : { x: x[2 * i]!, y: x[2 * i + 1]! }
  }
  /** Gradient entries for a point's x and y, skipping fixed corners. */
  const g2 = (id: string, gx: number, gy: number): Grad => {
    const i = index.get(id)
    return i === undefined ? [] : [{ i: 2 * i, v: gx }, { i: 2 * i + 1, v: gy }]
  }

  const distanceTerm = (id: string, kind: 'length' | 'measurement', ref: string, a: string, b: string, target: number, sigma: number, sigmaInfo: number, hard: boolean, threshold: number): Term => ({
    id,
    kind,
    ref,
    sigma,
    sigmaInfo,
    hard,
    threshold,
    residual: (x) => {
      const p = P(a, x)
      const q = P(b, x)
      return Math.hypot(q.x - p.x, q.y - p.y) - target
    },
    grad: (x) => {
      const p = P(a, x)
      const q = P(b, x)
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1e-9
      const ux = (q.x - p.x) / d
      const uy = (q.y - p.y) / d
      return [...g2(a, -ux, -uy), ...g2(b, ux, uy)]
    },
  })

  /** Heading of corner c -> q, with its gradient. */
  const headingGrad = (c: string, q: string, x: Float64Array) => {
    const p = P(c, x)
    const r = P(q, x)
    const dx = r.x - p.x
    const dy = r.y - p.y
    const l2 = dx * dx + dy * dy || 1e-12
    return { h: Math.atan2(dy, dx), grad: [...g2(c, dy / l2, -dx / l2), ...g2(q, -dy / l2, dx / l2)] }
  }

  const terms: Term[] = []
  for (const w of floor.walls) {
    if (!inGraph.has(w.from)) continue
    const id = `len:${w.id}`
    if (drop.has(id)) continue
    const hard = w.length.confirmed
    // a soft length aims at its length as first drawn, so solving again does not drift
    const target = hard ? w.length.value : (w.drawnLength ?? w.length.value)
    const sigma = hard ? w.length.toleranceMm : dim(target, w.length.source).toleranceMm
    terms.push(distanceTerm(id, 'length', w.id, w.from, w.to, target, sigma, sigma, hard, 2 * sigma))
  }
  for (const m of floor.measurements) {
    const id = `meas:${m.id}`
    if (drop.has(id) || !inGraph.has(m.a) || !inGraph.has(m.b)) continue
    const hard = m.value.confirmed
    terms.push(distanceTerm(id, 'measurement', m.id, m.a, m.b, m.value.value, m.value.toleranceMm, m.value.toleranceMm, hard, 2 * m.value.toleranceMm))
  }

  const at = wallsAt(floor)
  const wallById = new Map(floor.walls.map((w) => [w.id, w]))
  const pairs = anglePairs(floor)
  for (const pair of pairs) {
    const id = `ang:${pair.corner}:${pair.a}:${pair.b}`
    if (drop.has(id)) continue
    const corner = floor.corners.find((c) => c.id === pair.corner)!
    const typed = pair.twoWall && corner.angle.confirmed
    const snapped = pair.snapTo !== undefined
    const isFree = free.has(pair.corner)
    // A typed angle is an interior angle; the pair measures CCW from its lower-id wall, which is
    // either that angle or its complement to 360. Take whichever the drawing is nearer.
    const typedTarget = Math.abs(pair.current - corner.angle.value) <= Math.abs(pair.current - (360 - corner.angle.value)) ? corner.angle.value : 360 - corner.angle.value
    const target = (typed ? typedTarget : snapped ? pair.snapTo! : pair.drawn) * DEG
    const hard = (typed || snapped) && !isFree
    // a drawn angle is held only as well as it is known, so any measurement outweighs it
    const rough = corner.angle.source === 'sketch' || corner.angle.source === 'photo'
    const softSigma = rough ? ROUGH_ANGLE_SIGMA_RAD : SCANNED_ANGLE_SIGMA_RAD
    // snapped or typed angles are near-exact: typed lengths absorb a disagreement at their own
    // tolerance. Letting angles bend instead lets a taller room hide the offset (it stretches).
    const sigma = isFree ? FREE_ANGLE_SIGMA_RAD : hard ? HARD_ANGLE_SIGMA_RAD : softSigma
    const sigmaInfo = isFree ? sigma : hard ? HARD_ANGLE_SIGMA_RAD : softSigma
    const qa = otherEnd(wallById.get(pair.a)!, pair.corner)
    const qb = otherEnd(wallById.get(pair.b)!, pair.corner)
    terms.push({
      id,
      kind: 'angle',
      ref: pair.corner,
      sigma,
      sigmaInfo,
      hard,
      threshold: ANGLE_THRESHOLD_RAD,
      residual: (x) => {
        const ha = headingGrad(pair.corner, qa, x).h
        const hb = headingGrad(pair.corner, qb, x).h
        return wrap(hb - ha - target)
      },
      grad: (x) => {
        const a = headingGrad(pair.corner, qa, x)
        const b = headingGrad(pair.corner, qb, x)
        return [...b.grad, ...a.grad.map((e) => ({ i: e.i, v: -e.v }))]
      },
    })
  }

  // Fix rotation: the first wall at each anchor keeps its heading (snapped to 45° when close).
  for (const anchor of anchors) {
    const w = (at.get(anchor) ?? [])[0]
    if (!w) continue
    const q = otherEnd(w, anchor)
    const a = floor.corners.find((c) => c.id === anchor)!
    const b = floor.corners.find((c) => c.id === q)!
    const drawnDeg = heading(a, b)
    const target = (snapTarget(drawnDeg) ?? (Math.abs(drawnDeg) <= 3 || Math.abs(drawnDeg - 360) <= 3 ? 0 : drawnDeg)) * DEG
    terms.push({
      id: `head:${anchor}`,
      kind: 'heading',
      ref: anchor,
      sigma: HARD_ANGLE_SIGMA_RAD,
      sigmaInfo: HARD_ANGLE_SIGMA_RAD,
      hard: true,
      threshold: ANGLE_THRESHOLD_RAD,
      residual: (x) => wrap(headingGrad(anchor, q, x).h - target),
      grad: (x) => headingGrad(anchor, q, x).grad,
    })
  }

  return { terms, vars, x0, fixed, pairs, anchors }
}
