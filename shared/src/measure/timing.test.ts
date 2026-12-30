// The loop runs in the UI: isVerified on every change (it gates export), measurePlan after every
// answer. Budgets on a 40-wall floor of sketched rooms (all unsure, the worst case for planning).
import { describe, expect, it } from 'vitest'
import { isVerified, measurePlan } from './loop'
import { gridFloor } from '../test-fixtures/build'
import { solveFloor } from '../solver/solve'

function median(f: () => void): number {
  const times = Array.from({ length: 3 }, () => {
    const t0 = performance.now()
    f()
    return performance.now() - t0
  })
  return times.sort((a, b) => a - b)[1]!
}

function sketchedGrid() {
  const s = solveFloor(gridFloor(4, () => null))
  if (!s.ok) throw new Error('fixture')
  return s.floor
}

describe('measurement loop timing on a 40-wall floor', () => {
  it('isVerified stays cheap: it only checks what is unsure, it does not plan', () => {
    const f = sketchedGrid()
    expect(f.walls).toHaveLength(40)
    expect(isVerified(f)).toBe(false)
    expect(median(() => isVerified(f))).toBeLessThan(25)
  })

  it('planning the questions fits the 100 ms budget', () => {
    const f = sketchedGrid()
    expect(measurePlan(f).questions.length).toBeGreaterThan(0)
    expect(median(() => measurePlan(f))).toBeLessThan(100)
  })
})
