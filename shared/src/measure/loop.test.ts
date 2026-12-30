// W1-7: "A rectangle asks for 2 measurements, an L-shape for 4, and the loop stops when every
// dimension is within tolerance (±10 mm on walls that carry furniture, ±30 mm elsewhere)."
import { describe, expect, it } from 'vitest'
import { isVerified, measurePlan, needsConfirmation, targetSigma, type Question } from './loop'
import { solveFloor } from '../solver/solve'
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

/** A wobbly sketch of the true outline: corners moved up to ±5 % (deterministic). */
function sketchOf(truth: Pt[]): Pt[] {
  return truth.map(([x, y], i) => [x * (1 + 0.04 * Math.sin(i * 1.3)), y * (1 + 0.04 * Math.cos(i * 0.7))])
}

/** Answer each question with the true distance until the plan has none left. */
function answerAll(start: Floor, truth: Pt[]): { floor: Floor; asked: Question[] } {
  const at = (id: string) => truth[Number(id.slice(1)) - 1]!
  const distance = (a: string, b: string) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1])
  let f = solved(start)
  const asked: Question[] = []
  for (let guard = 0; guard < 20; guard++) {
    const q = measurePlan(f).questions[0]
    if (!q) break
    asked.push(q)
    const cmd: Command = q.kind === 'wall'
      ? { type: 'setLength', wallId: q.wallId, value: Math.round(distance(...endsOf(f, q.wallId))), source: 'typed' }
      : { type: 'addMeasurement', floorId: f.id, measurement: { id: `m${guard}`, a: q.a, b: q.b, value: Math.round(distance(q.a, q.b)), source: 'typed' } }
    f = solved(apply(f, [cmd]))
  }
  return { floor: f, asked }
}

function endsOf(f: Floor, wallId: string): [string, string] {
  const w = f.walls.find((x) => x.id === wallId)!
  return [w.from, w.to]
}

const RECT: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]
const L: Pt[] = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]]

describe('measurePlan', () => {
  it('a sketched rectangle asks for 2 measurements', () => {
    expect(measurePlan(solved(polygonFloor(sketchOf(RECT)))).questions).toHaveLength(2)
  })

  it('a sketched L-shape asks for 4', () => {
    expect(measurePlan(solved(polygonFloor(sketchOf(L)))).questions).toHaveLength(4)
  })

  it('answering every question ends verified, with every wall within its tolerance of the truth', () => {
    for (const truth of [RECT, L]) {
      const { floor, asked } = answerAll(polygonFloor(sketchOf(truth)), truth)
      expect(asked).toHaveLength(truth === RECT ? 2 : 4)
      expect(isVerified(floor)).toBe(true)
      expect(measurePlan(floor).unsure).toEqual([])
      for (const w of floor.walls) {
        const [a, b] = [truth[Number(w.from.slice(1)) - 1]!, truth[Number(w.to.slice(1)) - 1]!]
        expect(Math.abs(w.length.value - Math.hypot(a[0] - b[0], a[1] - b[1]))).toBeLessThanOrEqual(targetSigma(w))
      }
    }
  })

  it('furniture walls are held to ±10 mm, others to ±30 mm: a scanned room needs only its furniture walls', () => {
    const scanned = polygonFloor(RECT, { source: 'lidar' })
    const f = solved(apply(scanned, [{ type: 'setCarriesFurniture', wallId: 'w2', value: true }]))
    const plan = measurePlan(f)
    // lidar ±30 mm meets the 30 mm target everywhere except the furniture wall and its opposite
    expect(plan.unsure).toEqual(expect.arrayContaining(['w2']))
    expect(plan.unsure).not.toContain('w1')
    expect(plan.questions).toHaveLength(1)
    expect(targetSigma(f.walls.find((w) => w.id === 'w2')!)).toBe(10)
    expect(targetSigma(f.walls.find((w) => w.id === 'w1')!)).toBe(30)
  })

  it('a skipped wall is not asked again; another wall takes its place', () => {
    const f = solved(polygonFloor(sketchOf(RECT)))
    const first = measurePlan(f).questions[0]!
    if (first.kind !== 'wall') throw new Error('expected a wall')
    const after = measurePlan(f, new Set([first.wallId]))
    expect(after.questions.every((q) => q.kind !== 'wall' || q.wallId !== first.wallId)).toBe(true)
    expect(after.questions).toHaveLength(2)
  })

  it('a room with no square corner asks for a diagonal (its four sides cannot fix its shape)', () => {
    // isosceles trapezoid: angles 80.5° and 99.5°, none within 3° of a snap
    const truth: Pt[] = [[0, 0], [5000, 0], [4500, 3000], [500, 3000]]
    const { floor, asked } = answerAll(polygonFloor(truth), truth)
    expect(asked.some((q) => q.kind === 'diagonal')).toBe(true)
    expect(isVerified(floor)).toBe(true)
  })

  it('a room with two square corners needs no diagonal: its walls fix it', () => {
    const x4 = 3000 / Math.tan((80 * Math.PI) / 180)
    const truth: Pt[] = [[0, 0], [5000, 0], [5000, 3000], [x4, 3000]]
    const { floor, asked } = answerAll(polygonFloor(truth), truth)
    expect(asked.every((q) => q.kind === 'wall')).toBe(true)
    expect(isVerified(floor)).toBe(true)
  })

  it('a fully typed plan is verified and asks nothing', () => {
    const f = solved(polygonFloor(RECT, { source: 'typed' }))
    expect(measurePlan(f).questions).toEqual([])
    expect(isVerified(f)).toBe(true)
  })

  it('an empty floor is not verified', () => {
    expect(isVerified({ ...polygonFloor(RECT), corners: [], walls: [] })).toBe(false)
  })
})

describe('needsConfirmation', () => {
  const wall = polygonFloor(RECT, { source: 'lidar' }).walls[0]!
  it('asks to confirm a typed value more than 50 mm from a scanned length', () => {
    expect(needsConfirmation(wall, 4051)).toBe(true)
    expect(needsConfirmation(wall, 4050)).toBe(false)
    expect(needsConfirmation({ ...wall, length: dim(4000, 'sketch') }, 4500)).toBe(false)
  })
})

describe('doubted values (re-review)', () => {
  const RECT: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]
  const typed = (wallId: string, value: number): Command => ({ type: 'setLength', wallId, value, source: 'typed' })

  /** Every wall measured, so the plan is verified; then wall w1 is doubted. */
  function doubtedRect(): Floor {
    const f = solved(apply(polygonFloor(RECT), [typed('w1', 4000), typed('w2', 3000), typed('w3', 4000), typed('w4', 3000)]))
    expect(isVerified(f)).toBe(true)
    return solved(apply(f, [{ type: 'clearLength', wallId: 'w1' }]))
  }

  it('a doubted wall keeps the plan unverified, though the solver could infer it', () => {
    const f = doubtedRect()
    expect(f.recheck).toEqual(['w1'])
    expect(isVerified(f)).toBe(false)
    const plan = measurePlan(f)
    expect(plan.unsure).toContain('w1')
    expect(plan.questions[0]).toMatchObject({ kind: 'wall', wallId: 'w1' })
  })

  it('skipping a doubted wall does not verify the plan', () => {
    const plan = measurePlan(doubtedRect(), new Set(['w1']))
    expect(plan.questions).toEqual([])
    expect(plan.unsure).toContain('w1')
  })

  it('typing the doubted wall again clears the doubt and verifies', () => {
    const f = solved(apply(doubtedRect(), [typed('w1', 4000)]))
    expect(f.recheck).toEqual([])
    expect(isVerified(f)).toBe(true)
  })

  it('a doubted diagonal is removed and asked again until it is measured', () => {
    const f0 = solved(apply(polygonFloor(RECT), [typed('w1', 4000), typed('w2', 3000), { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c1', b: 'c3', value: 5000, source: 'typed' } }]))
    const f = solved(apply(f0, [{ type: 'doubtMeasurement', measurementId: 'm1' }]))
    expect(f.measurements).toEqual([])
    expect(f.recheck).toEqual(['c1~c3'])
    expect(isVerified(f)).toBe(false)
    expect(measurePlan(f).questions[0]).toMatchObject({ kind: 'diagonal', a: 'c1', b: 'c3' })
    const again = solved(apply(f, [{ type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm2', a: 'c3', b: 'c1', value: 5000, source: 'typed' } }]))
    expect(again.recheck).toEqual([])
  })

  it('deleting a doubted wall drops its doubt', () => {
    const f = apply(doubtedRect(), [{ type: 'deleteWall', wallId: 'w1' }])
    expect(f.recheck).toEqual([])
  })
})

describe('furniture walls (I4-3)', () => {
  const RECT: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]
  const typed = (wallId: string, value: number): Command => ({ type: 'setLength', wallId, value, source: 'typed' })
  const furniture = (wallId: string, value = true): Command => ({ type: 'setCarriesFurniture', wallId, value })

  /** Two walls typed: the rectangle is verified by inference, w3 and w4 never measured. */
  function inferred(): Floor {
    const f = solved(apply(polygonFloor(RECT), [typed('w1', 4000), typed('w2', 3000)]))
    expect(isVerified(f)).toBe(true)
    return f
  }

  it('a plan with an unconfirmed furniture wall cannot be verified, though the solver infers it', () => {
    const f = apply(inferred(), [furniture('w3')])
    expect(isVerified(f)).toBe(false)
    const plan = measurePlan(f)
    expect(plan.unsure).toContain('w3')
    expect(plan.questions[0]).toMatchObject({ kind: 'wall', wallId: 'w3' })
  })

  it('skipping it leaves the plan unverified', () => {
    const plan = measurePlan(apply(inferred(), [furniture('w3')]), new Set(['w3']))
    expect(plan.unsure).toContain('w3')
  })

  it('typing it verifies, and so does a laser value', () => {
    const marked = apply(inferred(), [furniture('w3')])
    expect(isVerified(solved(apply(marked, [typed('w3', 4000)])))).toBe(true)
    expect(isVerified(solved(apply(marked, [{ type: 'setLength', wallId: 'w3', value: 4000, source: 'laser' }])))).toBe(true)
  })

  it('unmarking the wall verifies the plan again', () => {
    expect(isVerified(apply(inferred(), [furniture('w3'), furniture('w3', false)]))).toBe(true)
  })
})
