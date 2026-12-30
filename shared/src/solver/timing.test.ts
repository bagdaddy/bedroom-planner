// The brief's budget: a solve runs inside the UI on every typed value. Keep it well under 100 ms,
// including the contradiction path with its cause search. (Measured on the test machine; the
// limit leaves room for slower CI runners, the target on a desktop is far below it.)
import { describe, expect, it } from 'vitest'
import { solveFloor } from './solve'
import { gridFloor as grid } from '../test-fixtures/build'

function median(f: () => void): number {
  const times = Array.from({ length: 5 }, () => {
    const t0 = performance.now()
    f()
    return performance.now() - t0
  })
  return times.sort((a, b) => a - b)[2]!
}

const BUDGET_MS = 100

describe('solver timing on a 40-wall floor', () => {
  it('a normal solve with every wall typed', () => {
    const f = grid(4, () => 3000)
    expect(f.walls).toHaveLength(40)
    expect(solveFloor(f).ok).toBe(true)
    expect(median(() => solveFloor(f))).toBeLessThan(BUDGET_MS / 4)
  })

  it('a contradiction with its cause search', () => {
    // every wall typed 3000, one of them 80 mm off
    const f = grid(4, (id) => (id === 'h1_2' ? 3080 : 3000))
    const r = solveFloor(f)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.contradiction.causes.some((c) => c.kind === 'typo' && c.id === 'h1_2')).toBe(true)
    expect(median(() => solveFloor(f))).toBeLessThan(BUDGET_MS)
  })

  it('a contradiction on a partly typed floor (only the horizontal walls typed)', () => {
    const f = grid(4, (id) => (id === 'h1_2' ? 3080 : id.startsWith('h') ? 3000 : null))
    const r = solveFloor(f)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.contradiction.causes.some((c) => c.kind === 'typo' && c.id === 'h1_2')).toBe(true)
    expect(median(() => solveFloor(f))).toBeLessThan(BUDGET_MS)
  })
})
