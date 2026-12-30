// W1-6: ten test rooms, contradictions, invariants. Expected values are computed by hand in each test.
import { describe, expect, it } from 'vitest'
import { solveFloor, type SolveResult } from './solve'
import { polygonFloor, projectOf, type Pt } from '../test-fixtures/build'
import { applyCommand, createHistory, execute, type Command } from '../commands'
import { dim } from '../model/dim'
import type { Floor, Project } from '../model/schema'
import { deriveRooms } from '../rooms/rooms'

const MM = 0.5
const DEG = 0.05

/** Apply raw commands (no solve) to a floor built from points. */
function setup(points: Pt[], commands: Command[] = []): Floor {
  let p: Project = projectOf(polygonFloor(points))
  for (const c of commands) {
    const r = applyCommand(p, c)
    if (!r.ok) throw new Error(r.error)
    p = r.project
  }
  return p.floors[0]!
}

function solved(r: SolveResult): Floor {
  if (!r.ok) throw new Error(`expected a solution, got: ${r.contradiction.message}`)
  return r.floor
}

const typed = (wallId: string, value: number): Command => ({ type: 'setLength', wallId, value, source: 'typed' })
const corner = (f: Floor, id: string) => f.corners.find((c) => c.id === id)!
const wall = (f: Floor, id: string) => f.walls.find((w) => w.id === id)!
const geomLen = (f: Floor, id: string) => {
  const w = wall(f, id)
  const a = corner(f, w.from)
  const b = corner(f, w.to)
  return Math.hypot(b.x - a.x, b.y - a.y)
}
const angleOf = (f: Floor, id: string) => corner(f, id).angle.value

function expectInvariant(f: Floor) {
  for (const w of f.walls) expect(Math.abs(geomLen(f, w.id) - w.length.value)).toBeLessThanOrEqual(2 * w.length.toleranceMm)
}

function expectRight(f: Floor, ids: string[]) {
  for (const id of ids) expect(Math.abs(angleOf(f, id) - 90)).toBeLessThan(DEG)
}

// Hand-drawn rectangle, about 4000 x 3000, every corner within 2° of square.
const WOBBLY_RECT: Pt[] = [[0, 0], [4060, 35], [4010, 2960], [-30, 3040]]

describe('ten test rooms', () => {
  it('1. rectangle: one typed wall stretches the room, angles snap, the anchor stays', () => {
    const f = solved(solveFloor(setup(WOBBLY_RECT, [typed('w1', 4120)])))
    expectRight(f, ['c1', 'c2', 'c3', 'c4'])
    expect(geomLen(f, 'w1')).toBeCloseTo(4120, 0)
    expect(Math.abs(geomLen(f, 'w3') - 4120)).toBeLessThan(MM)
    const w2 = Math.hypot(-50, 2925)
    const w4 = Math.hypot(30, 3040)
    // both sketch priors have σ = 1000 mm, so the fit is their plain mean
    expect(Math.abs(geomLen(f, 'w2') - (w2 + w4) / 2)).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'w4') - (w2 + w4) / 2)).toBeLessThan(MM)
    expect(corner(f, 'c1')).toMatchObject({ x: 0, y: 0 })
    expect(f.anchorCornerIds).toEqual(['c1'])
    expectInvariant(f)
  })

  it('2. square: two typed walls fix it', () => {
    const f = solved(solveFloor(setup([[0, 0], [3000, 20], [2990, 3010], [10, 2995]], [typed('w1', 3050), typed('w2', 2980)])))
    expect(Math.abs(geomLen(f, 'w3') - 3050)).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'w4') - 2980)).toBeLessThan(MM)
    expectRight(f, ['c1', 'c2', 'c3', 'c4'])
  })

  it('3. L-shape: four typed walls fix the other two, 270° at the notch', () => {
    const L: Pt[] = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]]
    const f = solved(solveFloor(setup(L, [typed('w1', 6100), typed('w2', 3050), typed('w4', 2020), typed('w5', 3000)])))
    expect(Math.abs(geomLen(f, 'w3') - 3100)).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'w6') - 5070)).toBeLessThan(MM)
    expect(Math.abs(angleOf(f, 'c4') - 270)).toBeLessThan(DEG)
    expectRight(f, ['c1', 'c2', 'c3', 'c5', 'c6'])
  })

  it('4. U-shape: six typed walls fix the other two', () => {
    const U: Pt[] = [[0, 0], [6000, 0], [6000, 4000], [4000, 4000], [4000, 1500], [2000, 1500], [2000, 4000], [0, 4000]]
    const f = solved(solveFloor(setup(U, [typed('w1', 6100), typed('w2', 4050), typed('w3', 2010), typed('w4', 2520), typed('w5', 2050), typed('w8', 4060)])))
    // x: w1 = w3 + w5 + w7; y: w2 - w4 + w6 - w8 = 0
    expect(Math.abs(geomLen(f, 'w7') - (6100 - 2010 - 2050))).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'w6') - (4060 + 2520 - 4050))).toBeLessThan(MM)
  })

  it('5. chamfer: 135° corners kept, three typed walls fix it', () => {
    const C: Pt[] = [[0, 0], [4000, 0], [4000, 2000], [3000, 3000], [0, 3000]]
    const f = solved(solveFloor(setup(C, [typed('w1', 4100), typed('w5', 3050), typed('w3', 1500)])))
    const leg = 1500 / Math.SQRT2
    expect(Math.abs(geomLen(f, 'w2') - (3050 - leg))).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'w4') - (4100 - leg))).toBeLessThan(MM)
    expect(Math.abs(angleOf(f, 'c3') - 135)).toBeLessThan(DEG)
    expect(Math.abs(angleOf(f, 'c4') - 135)).toBeLessThan(DEG)
  })

  it('6. true odd angle: 80° is kept, not snapped, and the room stretches without skewing', () => {
    const x4 = 3000 / Math.tan((80 * Math.PI) / 180)
    const f = solved(solveFloor(setup([[0, 0], [5000, 0], [5000, 3000], [x4, 3000]], [typed('w1', 5500)])))
    expect(corner(f, 'c1').snap).toBeUndefined()
    expect(Math.abs(angleOf(f, 'c1') - 80)).toBeLessThan(0.5)
    expect(Math.abs(angleOf(f, 'c4') - 100)).toBeLessThan(0.5)
    expectRight(f, ['c2', 'c3'])
    expect(Math.abs(geomLen(f, 'w1') - 5500)).toBeLessThan(MM)
    expect(deriveRooms(f)).toHaveLength(1)
  })

  it('7. snap undo: 88° snaps to 90, and keeping the drawn angles brings 88 back', () => {
    const x4 = 3000 / Math.tan((88 * Math.PI) / 180)
    const first = solved(solveFloor(setup([[0, 0], [4000, 0], [4000, 3000], [x4, 3000]])))
    expect(corner(first, 'c1').snap).toEqual({ to: 90, drawn: 88 })
    expect(Math.abs(angleOf(first, 'c1') - 90)).toBeLessThan(DEG)
    let p: Project = projectOf(first)
    for (const c of [{ type: 'snapOff', cornerId: 'c1' }, { type: 'snapOff', cornerId: 'c4' }, { type: 'solveFloor', floorId: 'f1' }] as Command[]) {
      const r = applyCommand(p, c)
      if (!r.ok) throw new Error(r.error)
      p = r.project
    }
    expect(Math.abs(angleOf(p.floors[0]!, 'c1') - 88)).toBeLessThan(0.5)
    expect(corner(p.floors[0]!, 'c1').snap).toBeUndefined()
  })

  it('8. three rooms in a row: a change spreads through shared walls and stops at a confirmed wall', () => {
    const f0 = threeRooms()
    const f = solved(solveFloor(applyAll(f0, [typed('T2', 3000), typed('T1', 3300)])))
    expect(Math.abs(geomLen(f, 'T1') - 3300)).toBeLessThan(MM)
    expect(Math.abs(geomLen(f, 'B1') - 3300)).toBeLessThan(MM)
    for (const id of ['T2', 'T3', 'B2', 'B3', 'V0', 'V1', 'V2', 'V3']) expect(Math.abs(geomLen(f, id) - 3000)).toBeLessThan(MM)
    // the right room keeps its shape and moves 300 mm away from the anchor
    expect(Math.abs(corner(f, 't3').x - 9300)).toBeLessThan(MM)
    expect(Math.abs(corner(f, 'b3').x - 9300)).toBeLessThan(MM)
  })

  it('9. openings: a sketched door keeps its proportion, a typed door stays pinned, widths never stretch', () => {
    const f0 = setup([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], [
      { type: 'addOpening', wallId: 'w1', opening: { id: 'dA', kind: 'door', anchorCorner: 'c1', offset: dim(1000, 'sketch'), width: dim(800, 'sketch'), sill: 0, head: 2100 } },
      { type: 'addOpening', wallId: 'w1', opening: { id: 'dB', kind: 'door', anchorCorner: 'c2', offset: dim(300, 'typed'), width: dim(900, 'typed'), sill: 0, head: 2100 } },
      typed('w1', 4800),
    ])
    const f = solved(solveFloor(f0))
    const dA = wall(f, 'w1').openings.find((o) => o.id === 'dA')!
    const dB = wall(f, 'w1').openings.find((o) => o.id === 'dB')!
    expect(dA.offset.value).toBeCloseTo(1200, 6)
    expect(dA.width.value).toBe(800)
    expect(dB.offset.value).toBe(300)
    expect(dB.width.value).toBe(900)
  })

  it('10. diagonal: four typed sides and one diagonal fix a real trapezoid', () => {
    // isosceles trapezoid: base 5000, top 4000, height 3000; angles 80.54° and 99.46°
    const leg = Math.hypot(500, 3000)
    const diag = Math.hypot(4500, 3000)
    const f0 = setup([[0, 0], [5040, 30], [4470, 2960], [540, 3030]], [
      typed('w1', 5000), typed('w2', leg), typed('w3', 4000), typed('w4', leg),
      { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c1', b: 'c3', value: diag, source: 'typed' } },
    ])
    const f = solved(solveFloor(f0))
    // law of cosines in triangle c1-c2-c3; an isosceles trapezoid has equal base angles
    const c2 = (Math.acos((5000 ** 2 + leg ** 2 - diag ** 2) / (2 * 5000 * leg)) * 180) / Math.PI
    expect(Math.abs(angleOf(f, 'c2') - c2)).toBeLessThan(DEG)
    expect(Math.abs(angleOf(f, 'c1') - c2)).toBeLessThan(DEG)
    expect(Math.abs(angleOf(f, 'c3') - (180 - c2))).toBeLessThan(DEG)
    expect(Math.abs(angleOf(f, 'c4') - (180 - c2))).toBeLessThan(DEG)
  })
})

describe('contradictions', () => {
  it('reports two opposite walls that disagree, with both typo causes and a not-square cause', () => {
    const f0 = setup(WOBBLY_RECT, [typed('w1', 4000), typed('w3', 4100)])
    const r = solveFloor(f0)
    expect(r.ok).toBe(false)
    if (r.ok) return
    const c = r.contradiction
    expect(c.involved.map((i) => i.id)).toEqual(expect.arrayContaining(['w1', 'w3']))
    const typos = Object.fromEntries(c.causes.filter((x) => x.kind === 'typo').map((x) => [x.id, x.kind === 'typo' ? x.impliedValue : 0]))
    expect(typos['w1']).toBeCloseTo(4100, -1)
    expect(typos['w3']).toBeCloseTo(4000, -1)
    // each typo says whether it is a wall length or a measurement, so callers never guess from the id
    expect(c.causes.filter((x) => x.kind === 'typo').every((x) => x.kind === 'typo' && x.target === 'length')).toBe(true)
    const ns = c.causes.find((x) => x.kind === 'not-square')
    expect(ns).toBeDefined()
    if (ns?.kind !== 'not-square') return
    const mid = midpoint(f0, ns.askDiagonal.a, ns.askDiagonal.b)
    expect(deriveRooms(f0).some((room) => pointIn(mid, room.polygon))).toBe(true)
  })

  it('a 2 mm disagreement is absorbed, not reported', () => {
    const f = solved(solveFloor(setup(WOBBLY_RECT, [typed('w1', 4000), typed('w2', 3000), typed('w3', 4002), typed('w4', 3000)])))
    expectInvariant(f)
  })

  it('a typed value that would collapse another wall is a contradiction', () => {
    const L: Pt[] = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]]
    const r = solveFloor(setup(L, [typed('w1', 6000), typed('w5', 6500)]))
    expect(r.ok).toBe(false)
    if (r.ok) return
    // w1 = w3 + w5 forces w3 to -500 mm: the collapsing wall and the typed value to recheck are named
    expect(r.contradiction.involved.map((i) => i.id)).toEqual(expect.arrayContaining(['w3', 'w5']))
    expect(r.contradiction.causes.some((c) => c.kind === 'typo' && c.id === 'w5')).toBe(true)
  })

  it('at command level a contradiction leaves the history untouched', () => {
    const h = createHistory(projectOf(setup(WOBBLY_RECT, [typed('w1', 4000)])))
    const r = execute(h, { type: 'batch', label: 'Measure', commands: [typed('w3', 4100), { type: 'solveFloor', floorId: 'f1' }] })
    expect(r.ok).toBe(false)
    expect(r.history).toBe(h)
  })
})

describe('solver rules', () => {
  it('a T-junction stays straight and square', () => {
    const f0 = threeRooms()
    const f = solved(solveFloor(applyAll(f0, [typed('T1', 3200)])))
    // t1 joins T1, T2 and V1: T1 and T2 stay in line, V1 square to them
    const t0 = corner(f, 't0')
    const t1 = corner(f, 't1')
    const t2 = corner(f, 't2')
    expect(Math.abs(t1.y - t0.y)).toBeLessThan(MM)
    expect(Math.abs(t2.y - t1.y)).toBeLessThan(MM)
    expect(Math.abs(corner(f, 'b1').x - t1.x)).toBeLessThan(MM)
  })

  it('a nested room keeps its own anchor and does not move when the outer room is measured', () => {
    const outer = polygonFloor([[0, 0], [6000, 0], [6000, 5000], [0, 5000]])
    const inner = polygonFloor([[2000, 2000], [3000, 2000], [3000, 3000], [2000, 3000]], { prefix: 'i' })
    const f0: Floor = { ...outer, corners: [...outer.corners, ...inner.corners], walls: [...outer.walls, ...inner.walls] }
    const f = solved(solveFloor(applyAll(f0, [typed('w1', 6500)])))
    for (const id of ['ic1', 'ic2', 'ic3', 'ic4']) {
      expect(corner(f, id).x).toBeCloseTo(corner(f0, id).x, 6)
      expect(corner(f, id).y).toBeCloseTo(corner(f0, id).y, 6)
    }
  })

  it('the anchor is the first confirmed wall in time, and stays put', () => {
    const step1 = solved(solveFloor(setup(WOBBLY_RECT, [typed('w3', 4100)])))
    expect(step1.anchorCornerIds).toEqual(['c3'])
    const c3 = corner(step1, 'c3')
    const step2 = solved(solveFloor(applyAll(step1, [typed('w2', 3100)])))
    expect(step2.anchorCornerIds).toEqual(['c3'])
    expect(corner(step2, 'c3')).toMatchObject({ x: c3.x, y: c3.y })
  })

  it('solving twice changes nothing', () => {
    const once = solved(solveFloor(setup(WOBBLY_RECT, [typed('w1', 4120)])))
    const twice = solved(solveFloor(once))
    for (const c of once.corners) {
      expect(Math.abs(corner(twice, c.id).x - c.x)).toBeLessThan(0.01)
      expect(Math.abs(corner(twice, c.id).y - c.y)).toBeLessThan(0.01)
    }
  })

  it('an 86.5° corner never drifts into a snap over several measurements', () => {
    const x4 = 3000 / Math.tan((86.5 * Math.PI) / 180)
    let f = solved(solveFloor(setup([[0, 0], [4000, 0], [4000, 3000], [x4, 3000]], [{ type: 'snapOff', cornerId: 'c4' }])))
    for (const [id, v] of [['w1', 4100], ['w2', 3050], ['w3', 3900]] as const) {
      f = solved(solveFloor(applyAll(f, [typed(id, v)])))
      expect(corner(f, 'c1').snap).toBeUndefined()
      expect(Math.abs(angleOf(f, 'c1') - 86.5)).toBeLessThan(0.6)
    }
  })

  it('typed corner angles are interior angles, whichever way the walls were drawn', () => {
    const f = polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], { source: 'typed' })
    expect(solveFloor(f).ok).toBe(true)
    const L = polygonFloor([[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]])
    const typedNotch = { ...L, corners: L.corners.map((c) => (c.id === 'c4' ? { ...c, angle: dim(270, 'typed') } : c)) }
    expect(solveFloor(typedNotch).ok).toBe(true)
  })

  it('corners with no walls are left alone', () => {
    const f0 = applyAll(setup(WOBBLY_RECT), [{ type: 'addCorner', floorId: 'f1', corner: { id: 'lone', x: 9000, y: 9000 } }])
    const f = solved(solveFloor(f0))
    expect(corner(f, 'lone')).toMatchObject({ x: 9000, y: 9000 })
  })

  it('the solveFloor command applies the solution as one undoable step', () => {
    const h0 = createHistory(projectOf(setup(WOBBLY_RECT)))
    const r = execute(h0, { type: 'batch', label: 'Measure', commands: [typed('w1', 4120), { type: 'solveFloor', floorId: 'f1' }] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.history.past).toHaveLength(1)
    expect(Math.abs(geomLen(r.history.present.floors[0]!, 'w3') - 4120)).toBeLessThan(MM)
  })
})

// ---- fixtures ----

function applyAll(f: Floor, commands: Command[]): Floor {
  let p: Project = projectOf(f)
  for (const c of commands) {
    const r = applyCommand(p, c)
    if (!r.ok) throw new Error(r.error)
    p = r.project
  }
  return p.floors[0]!
}

/** Three 3000 x 3000 rooms in a row. Top t0..t3, bottom b0..b3; walls T1..T3, B1..B3, V0..V3. */
function threeRooms(): Floor {
  const base = polygonFloor([[0, 0], [1, 0], [1, 1]])
  const corners = [0, 1, 2, 3].flatMap((i) => [
    { id: `t${i}`, x: i * 3000, y: 0, angle: dim(90, 'sketch') },
    { id: `b${i}`, x: i * 3000, y: 3000, angle: dim(90, 'sketch') },
  ])
  const w = (id: string, from: string, to: string) => ({ id, from, to, length: dim(3000, 'sketch'), thickness: dim(100, 'sketch'), carriesFurniture: false, openings: [] })
  const walls = [
    w('T1', 't0', 't1'), w('T2', 't1', 't2'), w('T3', 't2', 't3'),
    w('B1', 'b0', 'b1'), w('B2', 'b1', 'b2'), w('B3', 'b2', 'b3'),
    w('V0', 't0', 'b0'), w('V1', 't1', 'b1'), w('V2', 't2', 'b2'), w('V3', 't3', 'b3'),
  ]
  return { ...base, corners, walls }
}

function midpoint(f: Floor, a: string, b: string) {
  const pa = corner(f, a)
  const pb = corner(f, b)
  return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
}

function pointIn(p: { x: number; y: number }, poly: readonly { x: number; y: number }[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
