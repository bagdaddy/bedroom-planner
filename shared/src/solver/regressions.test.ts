// Regressions from the W1-6 review. Each test reproduces a finding before it was fixed.
import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { solveFloor } from './solve'
import { levenbergMarquardt } from './lm'
import type { Term } from './terms'
import { polygonFloor, projectOf, type Pt } from '../test-fixtures/build'
import { applyCommand, type Command } from '../commands'
import { dim } from '../model/dim'
import type { Floor, Project } from '../model/schema'

function apply(f: Floor, commands: Command[]): Floor {
  let p: Project = projectOf(f)
  for (const c of commands) {
    const r = applyCommand(p, c)
    if (!r.ok) throw new Error(r.error)
    p = r.project
  }
  return p.floors[0]!
}
function solved(f: Floor): Floor {
  const r = solveFloor(f)
  if (!r.ok) throw new Error(r.contradiction.message)
  return r.floor
}
const typed = (wallId: string, value: number): Command => ({ type: 'setLength', wallId, value, source: 'typed' })
const corner = (f: Floor, id: string) => f.corners.find((c) => c.id === id)!
const len = (f: Floor, id: string) => {
  const w = f.walls.find((x) => x.id === id)!
  const a = corner(f, w.from)
  const b = corner(f, w.to)
  return Math.hypot(b.x - a.x, b.y - a.y)
}
const RECT: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]

describe('two typed opposite walls that nearly agree', () => {
  it('across 0–100 mm the solve never stretches the room and never fails to settle', () => {
    const base = solved(apply(polygonFloor(RECT), [typed('w1', 4000)]))
    for (let d = 0; d <= 100; d += 2) {
      const r = solveFloor(apply(base, [typed('w3', 4000 + d)]))
      if (r.ok) {
        // within tolerance: the typed walls share the disagreement, the height does not move
        expect(Math.abs(len(r.floor, 'w2') - 3000)).toBeLessThan(5)
        expect(Math.abs(len(r.floor, 'w1') - 4000)).toBeLessThanOrEqual(10)
        expect(Math.abs(len(r.floor, 'w3') - (4000 + d))).toBeLessThanOrEqual(10)
      } else {
        expect(r.contradiction.message).not.toMatch(/settle|converge/)
        expect(r.contradiction.causes.length).toBeGreaterThan(0)
      }
    }
  })

  it('2 mm apart is accepted with the height unchanged', () => {
    const f = solved(apply(polygonFloor(RECT), [typed('w1', 4000), typed('w3', 4002)]))
    expect(Math.abs(len(f, 'w2') - 3000)).toBeLessThan(5)
  })

  it('a conflict well past tolerance is a contradiction whose not-square cause is a pair at the ends of w2 or w4', () => {
    const r = solveFloor(apply(polygonFloor(RECT), [typed('w1', 4000), typed('w3', 4100)]))
    if (r.ok) throw new Error('expected a contradiction')
    const ns = r.contradiction.causes.filter((c) => c.kind === 'not-square')
    expect(ns.length).toBeGreaterThan(0)
    for (const c of ns) {
      if (c.kind !== 'not-square') continue
      expect([['c2', 'c3'], ['c4', 'c1']].some((pair) => pair.every((id) => c.cornerIds.includes(id)))).toBe(true)
    }
  })
})

describe('solving again changes nothing', () => {
  it('an unsnapped rectangle-ish room does not drift over 30 solves', () => {
    // corners at about 96.4° and 83.6°, too far to snap
    const first = solved(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [-336, 2980]]))
    let f = first
    for (let i = 0; i < 30; i++) f = solved(f)
    for (const c of first.corners) {
      expect(Math.abs(corner(f, c.id).x - c.x)).toBeLessThan(0.01)
      expect(Math.abs(corner(f, c.id).y - c.y)).toBeLessThan(0.01)
    }
  })

  it('a snapOff / snapOn / snapOff cycle returns to the same plan', () => {
    const x4 = 3000 / Math.tan((88 * Math.PI) / 180)
    const start = solved(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [x4, 3000]]))
    const off = solved(apply(start, [{ type: 'snapOff', cornerId: 'c1' }, { type: 'snapOff', cornerId: 'c4' }]))
    const back = solved(apply(off, [{ type: 'snapOn', cornerId: 'c1' }, { type: 'snapOn', cornerId: 'c4' }]))
    const again = solved(apply(back, [{ type: 'snapOff', cornerId: 'c1' }, { type: 'snapOff', cornerId: 'c4' }]))
    for (const c of off.corners) {
      expect(Math.abs(corner(again, c.id).x - c.x)).toBeLessThan(0.01)
      expect(Math.abs(corner(again, c.id).y - c.y)).toBeLessThan(0.01)
    }
  })

  it('random wobbly rectangles: typed sides hold, corners square, a second solve matches (seeded)', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -40, max: 40, noNaN: true }), { minLength: 8, maxLength: 8 }), fc.integer({ min: 2500, max: 6000 }), fc.integer({ min: 2000, max: 5000 }), (wob, w, h) => {
        const pts: Pt[] = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y], i) => [x! + wob[2 * i]!, y! + wob[2 * i + 1]!])
        const f = solved(apply(polygonFloor(pts), [typed('w1', w), typed('w2', h)]))
        expect(Math.abs(len(f, 'w1') - w)).toBeLessThan(0.5)
        expect(Math.abs(len(f, 'w3') - w)).toBeLessThan(0.5)
        expect(Math.abs(len(f, 'w4') - h)).toBeLessThan(0.5)
        for (const c of f.corners) expect(Math.abs(c.angle.value - 90)).toBeLessThan(0.05)
        const g = solved(f)
        for (const c of f.corners) expect(Math.hypot(corner(g, c.id).x - c.x, corner(g, c.id).y - c.y)).toBeLessThan(0.01)
      }),
      { seed: 42, numRuns: 100 },
    )
  })
})

describe('edits after a solve', () => {
  it('splitting a wall after a solve leaves the floor solvable, whatever the new wall id', () => {
    const wobbly: Pt[] = [[0, 0], [4060, 35], [4010, 2960], [-30, 3040]]
    for (const newWallId of ['w0', 'w9']) {
      const f = solved(polygonFloor(wobbly))
      const split = apply(f, [{ type: 'splitWall', wallId: 'w1', newCornerId: 'c9', newWallId, at: { x: (corner(f, 'c1').x + corner(f, 'c2').x) / 2, y: (corner(f, 'c1').y + corner(f, 'c2').y) / 2 } }])
      expect(solveFloor(split).ok).toBe(true)
    }
  })

  it('each separate room keeps the anchor of its first typed wall', () => {
    const a = polygonFloor(RECT)
    const b = polygonFloor([[10000, 0], [13000, 0], [13000, 3000], [10000, 3000]], { prefix: 'b' })
    const f0: Floor = { ...a, corners: [...a.corners, ...b.corners], walls: [...a.walls, ...b.walls] }
    const step1 = solved(apply(f0, [typed('bw2', 3100)]))
    const bc2 = corner(step1, 'bc2')
    const step2 = solved(apply(step1, [typed('bw1', 3200)]))
    expect(corner(step2, 'bc2').x).toBeCloseTo(bc2.x, 6)
    expect(corner(step2, 'bc2').y).toBeCloseTo(bc2.y, 6)
  })

  it('the solver moves a sketched door on a wall it stretches (not only setLength)', () => {
    const f0 = apply(polygonFloor(RECT), [
      { type: 'addOpening', wallId: 'w1', opening: { id: 'd', kind: 'door', anchorCorner: 'c1', offset: dim(1000, 'sketch'), width: dim(800, 'sketch'), sill: 0, head: 2100 } },
      typed('w3', 4800),
    ])
    const f = solved(f0)
    const d = f.walls.find((w) => w.id === 'w1')!.openings[0]!
    expect(d.offset.value).toBeCloseTo(1200, 0)
    expect(d.width.value).toBe(800)
  })
})

describe('Levenberg–Marquardt honesty', () => {
  it('a problem with no minimum is reported as not converged', () => {
    // r(x) = 1 / (1 + x²): the cost only falls as x runs away
    const runaway: Term = {
      id: 't', kind: 'length', ref: 't', sigma: 1, sigmaInfo: 1, hard: false, threshold: 1,
      residual: (x) => 1 / (1 + x[0]! * x[0]!),
      grad: (x) => [{ i: 0, v: (-2 * x[0]!) / (1 + x[0]! * x[0]!) ** 2 }],
    }
    expect(levenbergMarquardt([runaway], Float64Array.from([1])).converged).toBe(false)
  })
})
