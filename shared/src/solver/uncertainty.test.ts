// How sure the plan is, and what measuring would change. Tolerance is read as 1σ.
import { describe, expect, it } from 'vitest'
import { freeDirections, sigmaAfter, uncertainty } from './uncertainty'
import { solveFloor } from './solve'
import { polygonFloor, projectOf, type Pt } from '../test-fixtures/build'
import { applyCommand, type Command } from '../commands'
import type { Floor, Project } from '../model/schema'

function prepared(points: Pt[], commands: Command[] = []): Floor {
  let p: Project = projectOf(polygonFloor(points))
  for (const c of commands) {
    const r = applyCommand(p, c)
    if (!r.ok) throw new Error(r.error)
    p = r.project
  }
  const s = solveFloor(p.floors[0]!)
  if (!s.ok) throw new Error(s.contradiction.message)
  return s.floor
}

const typed = (wallId: string, value: number): Command => ({ type: 'setLength', wallId, value, source: 'typed' })
const RECT: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]
const L: Pt[] = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]]

describe('uncertainty', () => {
  it('a sketched rectangle: each wall is the mean of two sketch priors, σ = 1000 / √2', () => {
    const u = uncertainty(prepared(RECT))
    for (const id of ['w1', 'w2', 'w3', 'w4']) expect(Math.abs(u.sigma[id]! - 1000 / Math.SQRT2)).toBeLessThan(1)
  })

  it('typing w1 makes w1 and its opposite w3 sure to the typed tolerance (5 mm ± 1 %)', () => {
    const u = uncertainty(prepared(RECT, [typed('w1', 4000)]))
    // 1/σ² = 1/5² + 1/1000² for the shared x-extent
    const expected = 1 / Math.sqrt(1 / 25 + 1 / 1e6)
    expect(Math.abs(u.sigma['w1']! - expected) / expected).toBeLessThan(0.01)
    expect(Math.abs(u.sigma['w3']! - expected) / expected).toBeLessThan(0.01)
    // the other direction is untouched: still the mean of two sketch priors
    expect(Math.abs(u.sigma['w2']! - 1000 / Math.SQRT2)).toBeLessThan(7)
    expect(Math.abs(u.sigma['w4']! - 1000 / Math.SQRT2)).toBeLessThan(7)
  })

  it('sigmaAfter predicts what typing a wall would do, without changing the floor', () => {
    const f = prepared(RECT)
    const after = sigmaAfter(f, [{ wallId: 'w2' }])
    expect(after['w4']!).toBeLessThan(6)
    expect(after['w1']!).toBeGreaterThan(500)
    expect(uncertainty(f).sigma['w4']!).toBeGreaterThan(500)
  })

  it('sigmaAfter takes a diagonal too', () => {
    const f = prepared(RECT, [typed('w1', 4000)])
    const after = sigmaAfter(f, [{ a: 'c1', b: 'c3' }])
    expect(after['w2']!).toBeLessThan(20)
  })

  it('free directions: a rectangle has 2, an L-shape 4', () => {
    expect(freeDirections(prepared(RECT))).toBe(2)
    expect(freeDirections(prepared(L))).toBe(4)
  })

  it('a furniture L meets ±10 mm on every wall after four walls are typed', () => {
    const furniture: Command[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'].map((wallId) => ({ type: 'setCarriesFurniture', wallId, value: true }))
    const before = prepared(L, furniture)
    expect(before.walls.every((w) => w.carriesFurniture)).toBe(true)
    expect(freeDirections(before, 10)).toBe(4)
    const f = prepared(L, [...furniture, typed('w1', 6000), typed('w2', 3000), typed('w4', 2000), typed('w5', 3000)])
    const u = uncertainty(f)
    for (const w of f.walls) expect(u.sigma[w.id]!).toBeLessThanOrEqual(10)
    expect(freeDirections(f, 10)).toBe(0)
  })
})
