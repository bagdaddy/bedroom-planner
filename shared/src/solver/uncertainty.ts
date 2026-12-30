// How sure the plan is: posterior σ of each wall length, and what a measurement would change.
import { EigenvalueDecomposition, Matrix } from 'ml-matrix'
import type { Floor } from '../model/schema'
import { buildProblem, type Problem } from './terms'
import { information } from './lm'
import { inverse } from 'ml-matrix'
import { dim } from '../model/dim'

export type Candidate = { wallId: string } | { a: string; b: string }

/** σ of a typed measurement, used to predict what measuring would do. */
export const TYPED_SIGMA_MM = dim(1, 'typed').toleranceMm

export type Uncertainty = {
  /** 1σ per wall length, mm. */
  sigma: Record<string, number>
  covariance: Matrix
  /** The information matrix the covariance inverts; measurements are added here, not by rank-one updates (H is badly conditioned). */
  information: Matrix
  problem: Problem
}

/** ∂(distance a–b)/∂x as a dense vector. */
export function distanceGradient(problem: Problem, floor: Floor, a: string, b: string): Float64Array {
  const g = new Float64Array(problem.vars.length * 2)
  const index = new Map(problem.vars.map((id, i) => [id, i]))
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const pa = pos.get(a)!
  const pb = pos.get(b)!
  const d = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1e-9
  const ux = (pb.x - pa.x) / d
  const uy = (pb.y - pa.y) / d
  const ia = index.get(a)
  const ib = index.get(b)
  if (ia !== undefined) {
    g[2 * ia] = -ux
    g[2 * ia + 1] = -uy
  }
  if (ib !== undefined) {
    g[2 * ib] = ux
    g[2 * ib + 1] = uy
  }
  return g
}

function quad(C: Matrix, g: Float64Array): number {
  let s = 0
  for (let i = 0; i < g.length; i++) {
    if (g[i] === 0) continue
    for (let j = 0; j < g.length; j++) if (g[j] !== 0) s += g[i]! * C.get(i, j) * g[j]!
  }
  return s
}

function endsOf(floor: Floor, c: Candidate): [string, string] {
  if ('wallId' in c) {
    const w = floor.walls.find((x) => x.id === c.wallId)
    if (!w) throw new Error(`wall "${c.wallId}" not found`)
    return [w.from, w.to]
  }
  return [c.a, c.b]
}

function sigmas(floor: Floor, problem: Problem, C: Matrix): Record<string, number> {
  return Object.fromEntries(floor.walls.map((w) => [w.id, Math.sqrt(Math.max(0, quad(C, distanceGradient(problem, floor, w.from, w.to))))]))
}

/** Uncertainty at the floor's current geometry (solve first for meaningful numbers). */
export function uncertainty(floor: Floor): Uncertainty {
  const problem = buildProblem(floor)
  const H = information(problem.terms, problem.x0)
  const C = inverse(H)
  return { sigma: sigmas(floor, problem, C), covariance: C, information: H, problem }
}

/** 1σ of the distance between two corners under covariance C. */
export function distanceSigma(floor: Floor, base: Uncertainty, a: string, b: string, C: Matrix = base.covariance): number {
  return Math.sqrt(Math.max(0, quad(C, distanceGradient(base.problem, floor, a, b))))
}

/** Covariance after the candidates are measured (typed, ±5 mm): their information added to H, inverted again. */
export function covarianceAfter(floor: Floor, candidates: readonly Candidate[], base: Uncertainty = uncertainty(floor)): Matrix {
  if (candidates.length === 0) return base.covariance
  const H = base.information.clone()
  const w = 1 / (TYPED_SIGMA_MM * TYPED_SIGMA_MM)
  for (const cand of candidates) {
    const [a, b] = endsOf(floor, cand)
    const g = distanceGradient(base.problem, floor, a, b)
    for (let i = 0; i < g.length; i++) {
      if (g[i] === 0) continue
      for (let j = 0; j < g.length; j++) if (g[j] !== 0) H.set(i, j, H.get(i, j) + w * g[i]! * g[j]!)
    }
  }
  return inverse(H)
}

/** σ per wall after the candidates are measured. */
export function sigmaAfter(floor: Floor, candidates: readonly Candidate[], base: Uncertainty = uncertainty(floor)): Record<string, number> {
  return sigmas(floor, base.problem, covarianceAfter(floor, candidates, base))
}

/** How many independent wall-length directions are still wider than `thresholdMm` (1σ). */
export function freeDirections(floor: Floor, thresholdMm = 30, base: Uncertainty = uncertainty(floor)): number {
  const G = new Matrix(floor.walls.map((w) => Array.from(distanceGradient(base.problem, floor, w.from, w.to))))
  if (G.columns === 0) return 0
  const S = G.mmul(base.covariance).mmul(G.transpose())
  const eig = new EigenvalueDecomposition(S, { assumeSymmetric: true })
  return eig.realEigenvalues.filter((v) => v > thresholdMm * thresholdMm).length
}
