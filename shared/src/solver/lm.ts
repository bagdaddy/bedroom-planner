// Levenberg–Marquardt over the terms of a Problem, with dense normal equations (floors are small).
import { CholeskyDecomposition, Matrix, solve, inverse } from 'ml-matrix'
import type { Term } from './terms'

export const MAX_ITERATIONS = 50
/** Converged when no coordinate moves more than this (mm). */
export const STEP_TOLERANCE_MM = 0.01
/** Also converged when an accepted step lowers the cost by less than this fraction. */
export const COST_TOLERANCE = 1e-10
/** A gradient this small, relative to the cost, counts as flat. */
export const FLAT_GRADIENT = 1e-6

export type LmResult = { x: Float64Array; iterations: number; converged: boolean; cost: number }

export type SigmaOf = (t: Term) => number
const solveSigma: SigmaOf = (t) => t.sigma

export function cost(terms: readonly Term[], x: Float64Array, sigmaOf: SigmaOf = solveSigma): number {
  let c = 0
  for (const t of terms) {
    const r = t.residual(x) / sigmaOf(t)
    c += r * r
  }
  return c
}

/** JᵀJ and Jᵀr with each row scaled by 1/σ (σ chosen by `sigmaOf`). */
export function normalEquations(terms: readonly Term[], x: Float64Array, sigmaOf: SigmaOf = solveSigma) {
  const n = x.length
  const H = Matrix.zeros(n, n)
  const g = new Float64Array(n)
  for (const t of terms) {
    const s = sigmaOf(t)
    const r = t.residual(x) / s
    const grad = t.grad(x)
    for (const a of grad) {
      g[a.i]! += (a.v / s) * r
      for (const b of grad) H.set(a.i, b.i, H.get(a.i, b.i) + (a.v / s) * (b.v / s))
    }
  }
  return { H, g }
}

export function levenbergMarquardt(terms: readonly Term[], x0: Float64Array, sigmaOf: SigmaOf = solveSigma): LmResult {
  const n = x0.length
  let x = Float64Array.from(x0)
  if (n === 0) return { x, iterations: 0, converged: true, cost: cost(terms, x, sigmaOf) }
  let lambda = 1e-3
  let current = cost(terms, x, sigmaOf)
  for (let iter = 1; iter <= MAX_ITERATIONS; iter++) {
    const { H, g } = normalEquations(terms, x, sigmaOf)
    let accepted = false
    for (let attempt = 0; attempt < 12 && !accepted; attempt++) {
      const A = H.clone()
      for (let i = 0; i < n; i++) A.set(i, i, H.get(i, i) * (1 + lambda) + 1e-12)
      const rhs = Matrix.columnVector(Array.from(g).map((v) => -v))
      // A is symmetric positive definite after damping: Cholesky is cheaper than a general solve
      const delta = solveSpd(A, rhs).to1DArray()
      const next = Float64Array.from(x, (v, i) => v + delta[i]!)
      const c = cost(terms, next, sigmaOf)
      if (Number.isFinite(c) && c <= current) {
        const step = Math.max(...delta.map(Math.abs))
        const stalled = current - c <= COST_TOLERANCE * current
        x = next
        current = c
        lambda = Math.max(lambda / 10, 1e-12)
        accepted = true
        if (step < STEP_TOLERANCE_MM || stalled) return { x, iterations: iter, converged: true, cost: current }
      } else {
        lambda *= 10
      }
    }
    // no step lowers the cost: a minimum only if the gradient is (numerically) flat
    if (!accepted) return { x, iterations: iter, converged: Math.max(...g.map(Math.abs)) <= FLAT_GRADIENT * (1 + current), cost: current }
  }
  return { x, iterations: MAX_ITERATIONS, converged: false, cost: current }
}

/** Information matrix of the unknowns, with confirmed terms weighted at their own tolerance. */
export function information(terms: readonly Term[], x: Float64Array): Matrix {
  const { H } = normalEquations(terms, x, (t) => t.sigmaInfo)
  for (let i = 0; i < x.length; i++) H.set(i, i, H.get(i, i) + 1e-12)
  return H
}

export function covariance(terms: readonly Term[], x: Float64Array): Matrix {
  return inverse(information(terms, x))
}

/**
 * Solve A·x = b for the damped normal matrix. It is symmetric positive definite in exact
 * arithmetic; Cholesky needs exact symmetry, so average out rounding first. Falls back to a
 * general solve if A is not positive definite after all.
 */
function solveSpd(A: Matrix, b: Matrix): Matrix {
  const sym = A.clone().add(A.transpose()).div(2)
  const chol = new CholeskyDecomposition(sym)
  return chol.isPositiveDefinite() ? chol.solve(b) : solve(A, b)
}
