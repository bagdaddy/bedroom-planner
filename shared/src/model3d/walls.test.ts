// W2-3 geometry: walls as extruded outlines with holes for openings, on stacked floors.
import { describe, expect, it } from 'vitest'
import { buildingModel, wallPieces, wallSolid } from './walls'
import { EXPORT_PLANS } from '../test-fixtures/exportPlans'
import { door, polygonFloor, projectOf } from '../test-fixtures/build'
import { applyCommand, type Command } from '../commands'
import { deriveRooms } from '../rooms/rooms'
import type { Project } from '../model/schema'

function ok(p: Project, ...cmds: Command[]): Project {
  return cmds.reduce((q, c) => {
    const r = applyCommand(q, c)
    if (!r.ok) throw new Error(r.error)
    return r.project
  }, p)
}

/** 4000 × 3000, walls 100 mm thick; a door on w1 (bottom) 500 mm from c1, 800 wide. */
function room(): Project {
  return ok(projectOf(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 500) })
}

const area = (pts: readonly { x: number; y: number }[]) => Math.abs(pts.reduce((t, p, i) => t + p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y, 0)) / 2

describe('wall solids', () => {
  it('a wall runs along its centreline from its from-corner, with its mitred outline', () => {
    const f = room().floors[0]!
    const s = wallSolid(f, f.walls[0]!, 2700)
    expect(s.start).toEqual({ x: 0, y: 0 })
    expect(s.length).toBeCloseTo(4000, 6)
    expect(s.direction.x).toBeCloseTo(1, 9)
    expect(s).toMatchObject({ thickness: 100, baseZ: 0, height: 2700 })
    // outer corners at (-50, -50) and (4050, -50), inner at (50, 50) and (3950, 50)
    const xs = s.outline.map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(-50, 6)
    expect(Math.max(...xs)).toBeCloseTo(4050, 6)
  })

  it('a door is a hole at its distance from its corner, from the floor to its head', () => {
    const f = room().floors[0]!
    expect(wallSolid(f, f.walls[0]!, 2700).holes).toEqual([{ openingId: 'd1', kind: 'door', u0: 500, u1: 1300, z0: 0, z1: 2100 }])
  })

  it('an opening measured from the far corner lands at the same place', () => {
    const p = ok(projectOf(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c2', 500) })
    const f = p.floors[0]!
    const h = wallSolid(f, f.walls[0]!, 2700).holes[0]!
    expect([h.u0, h.u1]).toEqual([2700, 3500])
  })

  it('the pieces fill the mitred outline minus the holes exactly, and never enter a hole', () => {
    const f = ok(room(), { type: 'addOpening', wallId: 'w1', opening: { ...door('win', 'c1', 2500, 1000), kind: 'window', sill: 900, head: 2100 } }).floors[0]!
    const s = wallSolid(f, f.walls[0]!, 2700)
    const pieces = wallPieces(s)
    const volume = pieces.reduce((v, b) => v + area(b.outline) * (b.z1 - b.z0), 0)
    const holes = s.holes.reduce((v, h) => v + (h.u1 - h.u0) * s.thickness * (h.z1 - h.z0), 0)
    expect(volume).toBeCloseTo(area(s.outline) * s.height - holes, 3)
    const u = (p: { x: number; y: number }) => (p.x - s.start.x) * s.direction.x + (p.y - s.start.y) * s.direction.y
    for (const b of pieces) {
      const lo = Math.min(...b.outline.map(u))
      const hi = Math.max(...b.outline.map(u))
      for (const h of s.holes) expect(hi <= h.u0 + 1e-6 || lo >= h.u1 - 1e-6 || b.z1 <= h.z0 || b.z0 >= h.z1).toBe(true)
    }
  })

  it('collinear walls meeting at a T end square at the junction instead of overlapping', () => {
    const p = EXPORT_PLANS['two-floors']!()
    const f = p.floors.find((x) => x.id === 'f1')!
    const w1 = wallSolid(f, f.walls.find((w) => w.id === 'w1')!, 2700)
    const w5 = wallSolid(f, f.walls.find((w) => w.id === 'w5')!, 2700)
    const maxX = Math.max(...w1.outline.map((q) => q.x))
    const minX = Math.min(...w5.outline.map((q) => q.x))
    expect(maxX).toBeLessThanOrEqual(minX + 1e-6)
  })

  it('openings squeezed into each other by a shorter wall are clipped, not doubled', () => {
    const p = ok(room(), { type: 'addOpening', wallId: 'w1', opening: door('d2', 'c2', 500) }, { type: 'setLength', wallId: 'w1', value: 1500, source: 'typed' })
    const f = p.floors[0]!
    const holes = wallSolid(f, f.walls[0]!, 2700).holes
    for (let i = 1; i < holes.length; i++) expect(holes[i]!.u0).toBeGreaterThanOrEqual(holes[i - 1]!.u1 - 1e-9)
  })
})

describe('building model', () => {
  it('stacks floors at their elevation, with each wall at its room height and slabs under the rooms', () => {
    const ground = polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], { id: 'f1' })
    const upper = { ...polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], { id: 'f2', prefix: 'u' }), elevation: 2900 }
    let p = projectOf(ground, upper)
    const upperRoom = deriveRooms(p.floors[1]!)[0]!
    p = ok(p, { type: 'setRoomHeight', floorId: 'f2', roomId: upperRoom.id, value: 3100 })
    const m = buildingModel(p)
    expect(m.floors.map((f) => [f.floorId, f.walls.length, f.slabs.length])).toEqual([['f1', 4, 1], ['f2', 4, 1]])
    expect(m.floors[1]!.walls.every((w) => w.baseZ === 2900 && w.height === 3100)).toBe(true)
    expect(m.floors[0]!.walls.every((w) => w.height === 2700)).toBe(true)
    expect(m.floors[1]!.slabs[0]).toMatchObject({ topZ: 2900, thickness: 200 })
  })
})
