// The brief's budget: a solve runs inside the UI on every typed value. Keep it well under 100 ms,
// including the contradiction path with its cause search. (Measured on the test machine; the
// limit leaves room for slower CI runners, the target on a desktop is far below it.)
import { describe, expect, it } from 'vitest'
import { solveFloor } from './solve'
import { polygonFloor } from '../test-fixtures/build'
import { dim } from '../model/dim'
import type { Floor } from '../model/schema'

/** n × n rooms of 3000 mm, slightly jittered; walls h{col}_{row} and v{col}_{row}; 2n(n+1) walls. */
function grid(n: number, typedValue: (id: string) => number | null): Floor {
  const jitter = (i: number) => 25 * Math.sin(i * 1.9)
  const corners = Array.from({ length: (n + 1) * (n + 1) }, (_, k) => {
    const col = k % (n + 1)
    const row = Math.floor(k / (n + 1))
    return { id: `p${col}_${row}`, x: col * 3000 + jitter(k), y: row * 3000 + jitter(k + 11), angle: dim(90, 'sketch') }
  })
  const wall = (id: string, from: string, to: string) => {
    const v = typedValue(id)
    return { id, from, to, length: v === null ? dim(3000, 'sketch') : dim(v, 'typed'), thickness: dim(100, 'sketch'), carriesFurniture: false, openings: [] }
  }
  const walls = []
  for (let row = 0; row <= n; row++) for (let col = 0; col < n; col++) walls.push(wall(`h${col}_${row}`, `p${col}_${row}`, `p${col + 1}_${row}`))
  for (let col = 0; col <= n; col++) for (let row = 0; row < n; row++) walls.push(wall(`v${col}_${row}`, `p${col}_${row}`, `p${col}_${row + 1}`))
  return { ...polygonFloor([[0, 0], [1, 0], [1, 1]]), corners, walls }
}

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
