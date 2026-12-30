// How sure the plan is: posterior σ of each wall length, and what a measurement would change.
import { EigenvalueDecomposition, Matrix } from 'ml-matrix'
import type { Floor } from '../model/schema'
import { buildProblem, type Problem } from './terms'
import { covariance } from './lm'
import { dim } from '../model/dim'

export type Candidate = { wallId: string } | { a: string; b: string }

/** σ of a typed measurement, used to predict what measuring would do. */
export const TYPED_SIGMA_MM = dim(1, 'typed').toleranceMm

export type Uncertainty = {
  /** 1σ per wall length, mm. */
  sigma: Record<string, number>
  covariance: Matrix
  problem: Problem
}

/** ∂(distance a–b)/∂x as a dense vector. */
function distanceGradient(problem: Problem, floor: Floor, a: string, b: string): Float64Array {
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
  const C = covariance(problem.terms, problem.x0)
  return { sigma: sigmas(floor, problem, C), covariance: C, problem }
}

/** σ per wall after the candidates are measured (typed, ±5 mm), by rank-one updates. */
export function sigmaAfter(floor: Floor, candidates: readonly Candidate[], base: Uncertainty = uncertainty(floor)): Record<string, number> {
  let C = base.covariance
  for (const cand of candidates) {
    const [a, b] = endsOf(floor, cand)
    const g = distanceGradient(base.problem, floor, a, b)
    const gv = Matrix.columnVector(Array.from(g))
    const Cg = C.mmul(gv)
    const denom = TYPED_SIGMA_MM * TYPED_SIGMA_MM + quad(C, g)
    C = C.sub(Cg.mmul(Cg.transpose()).div(denom))
  }
  return sigmas(floor, base.problem, C)
}

/** How many independent wall-length directions are still wider than `thresholdMm` (1σ). */
export function freeDirections(floor: Floor, thresholdMm = 30, base: Uncertainty = uncertainty(floor)): number {
  const G = new Matrix(floor.walls.map((w) => Array.from(distanceGradient(base.problem, floor, w.from, w.to))))
  if (G.columns === 0) return 0
  const S = G.mmul(base.covariance).mmul(G.transpose())
  const eig = new EigenvalueDecomposition(S, { assumeSymmetric: true })
  return eig.realEigenvalues.filter((v) => v > thresholdMm * thresholdMm).length
}
