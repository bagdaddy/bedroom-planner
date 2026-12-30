// W2-3 geometry: walls as extruded outlines with holes for openings, on stacked floors.
import { describe, expect, it } from 'vitest'
import { buildingModel, wallBoxes, wallSolid } from './walls'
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

describe('wall solids', () => {
  it('a wall runs along its centreline, extended at both corners by half the other wall so corners close', () => {
    const f = room().floors[0]!
    const s = wallSolid(f, f.walls[0]!, 2700)
    expect(s.start).toEqual({ x: -50, y: 0 })
    expect(s.length).toBeCloseTo(4100, 6)
    expect(s.direction.x).toBeCloseTo(1, 9)
    expect(s.thickness).toBe(100)
    expect(s).toMatchObject({ baseZ: 0, height: 2700 })
  })

  it('a door is a hole at its distance from its corner, from the floor to its head', () => {
    const f = room().floors[0]!
    const s = wallSolid(f, f.walls[0]!, 2700)
    expect(s.holes).toEqual([{ openingId: 'd1', kind: 'door', u0: 550, u1: 1350, z0: 0, z1: 2100 }])
  })

  it('an opening measured from the far corner lands at the same place', () => {
    const p = ok(projectOf(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c2', 500) })
    const f = p.floors[0]!
    const h = wallSolid(f, f.walls[0]!, 2700).holes[0]!
    // 500 mm from c2 at x = 4000: the door spans x 2700..3500, u = x + 50
    expect([h.u0, h.u1]).toEqual([2750, 3550])
  })

  it('a wall split into boxes around its openings covers the wall minus the holes exactly', () => {
    const f = ok(room(), { type: 'addOpening', wallId: 'w1', opening: { ...door('win', 'c1', 2500, 1000), kind: 'window', sill: 900, head: 2100 } }).floors[0]!
    const s = wallSolid(f, f.walls[0]!, 2700)
    const boxes = wallBoxes(s)
    const volume = boxes.reduce((v, b) => v + (b.u1 - b.u0) * (b.z1 - b.z0), 0)
    const holes = s.holes.reduce((v, h) => v + (h.u1 - h.u0) * (h.z1 - h.z0), 0)
    expect(volume).toBeCloseTo(s.length * s.height - holes, 6)
    // no box overlaps a hole
    for (const b of boxes) for (const h of s.holes) expect(b.u1 <= h.u0 || b.u0 >= h.u1 || b.z1 <= h.z0 || b.z0 >= h.z1).toBe(true)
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
