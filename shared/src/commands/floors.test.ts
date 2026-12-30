// W2-1: "Two floors line up at the stairwell corner after alignment."
// W2-2: "Changing a room's height changes only that room's walls."
import { describe, expect, it } from 'vitest'
import { applyCommand, type Command } from './index'
import { polygonFloor, projectOf } from '../test-fixtures/build'
import type { Project } from '../model/schema'
import { deriveRooms } from '../rooms/rooms'
import { wallHeights } from '../rooms/heights'

function ok(project: Project, ...cmds: Command[]): Project {
  return cmds.reduce((p, cmd) => {
    const r = applyCommand(p, cmd)
    if (!r.ok) throw new Error(r.error)
    return r.project
  }, project)
}
function fails(project: Project, cmd: Command): string {
  const r = applyCommand(project, cmd)
  if (r.ok) throw new Error('expected failure')
  return r.error
}

/** Ground floor 6000 × 4000; the stairwell is its corner c3 at (6000, 4000). */
function twoFloors(): Project {
  const ground = polygonFloor([[0, 0], [6000, 0], [6000, 4000], [0, 4000]], { id: 'f1' })
  // the upper floor was drawn on its own, shifted: its stairwell corner u3 sits at (6500, 4300)
  const upper = { ...polygonFloor([[500, 300], [6500, 300], [6500, 4300], [500, 4300]], { id: 'f2', prefix: 'u' }), name: 'First floor', elevation: 2900 }
  return projectOf(ground, upper)
}

const corner = (p: Project, floorId: string, id: string) => p.floors.find((f) => f.id === floorId)!.corners.find((c) => c.id === id)!

describe('floors (W2-1)', () => {
  it('two floors line up at the stairwell corner after alignment', () => {
    const p = ok(
      twoFloors(),
      { type: 'setReferencePoint', floorId: 'f1', x: 6000, y: 4000 },
      { type: 'setReferencePoint', floorId: 'f2', x: 6500, y: 4300 },
      { type: 'alignFloor', floorId: 'f2', toFloorId: 'f1' },
    )
    expect(corner(p, 'f2', 'uc3')).toMatchObject({ x: 6000, y: 4000 })
    expect(corner(p, 'f2', 'uc1')).toMatchObject({ x: 0, y: 0 })
    expect(p.floors[1]!.referencePoint).toEqual({ x: 6000, y: 4000 })
    // the ground floor did not move
    expect(corner(p, 'f1', 'c3')).toMatchObject({ x: 6000, y: 4000 })
  })

  it('aligning keeps wall ids, lengths and room ids (it only moves the floor)', () => {
    const before = twoFloors()
    const p = ok(before, { type: 'setReferencePoint', floorId: 'f2', x: 6500, y: 4300 }, { type: 'alignFloor', floorId: 'f2', toFloorId: 'f1' })
    expect(p.floors[1]!.walls.map((w) => [w.id, w.length.value])).toEqual(before.floors[1]!.walls.map((w) => [w.id, w.length.value]))
    expect(deriveRooms(p.floors[1]!).map((r) => r.id)).toEqual(deriveRooms(before.floors[1]!).map((r) => r.id))
  })

  it('a floor can be renamed, raised and given a slab thickness', () => {
    const p = ok(twoFloors(), { type: 'setFloor', floorId: 'f2', patch: { name: 'Attic', elevation: 3100, slabThickness: 250 } })
    expect(p.floors[1]).toMatchObject({ name: 'Attic', elevation: 3100, slabThickness: 250 })
  })

  it('a negative slab, an empty name or an unknown floor is refused', () => {
    expect(fails(twoFloors(), { type: 'setFloor', floorId: 'f2', patch: { slabThickness: -1 } })).toMatch(/slab/)
    expect(fails(twoFloors(), { type: 'setFloor', floorId: 'f2', patch: { name: '  ' } })).toMatch(/name/)
    expect(fails(twoFloors(), { type: 'alignFloor', floorId: 'f2', toFloorId: 'nope' })).toMatch(/nope/)
    expect(fails(twoFloors(), { type: 'alignFloor', floorId: 'f2', toFloorId: 'f2' })).toMatch(/itself/)
  })

  it('a floor can be deleted, but never the last one', () => {
    const p = ok(twoFloors(), { type: 'deleteFloor', floorId: 'f2' })
    expect(p.floors.map((f) => f.id)).toEqual(['f1'])
    expect(fails(p, { type: 'deleteFloor', floorId: 'f1' })).toMatch(/last floor/)
  })
})

/** Two rooms side by side sharing wall m: left room c1-m1-m2-c4, right room m1-c2-c3-m2. */
function twoRooms(): Project {
  const f = polygonFloor([[0, 0], [3000, 0], [6000, 0], [6000, 4000], [3000, 4000], [0, 4000]], { id: 'f1' })
  return ok(projectOf(f), { type: 'addWall', floorId: 'f1', wall: { id: 'wm', from: 'c2', to: 'c5' } })
}

describe('heights (W2-2)', () => {
  it("changing a room's height changes only that room's walls", () => {
    const p0 = twoRooms()
    const rooms = deriveRooms(p0.floors[0]!)
    expect(rooms).toHaveLength(2)
    const right = rooms.find((r) => r.polygon.some((v) => v.x === 6000))!
    const left = rooms.find((r) => r !== right)!
    const before = wallHeights(p0.floors[0]!)
    const p = ok(p0, { type: 'setRoomHeight', floorId: 'f1', roomId: right.id, value: 3200 })
    const after = wallHeights(p.floors[0]!)
    for (const w of p.floors[0]!.walls) {
      const inRight = right.wallIds.includes(w.id)
      // walls of the right room (the shared one included) are taller, the left room's own walls are not
      expect(after.get(w.id), w.id).toBe(inRight ? 3200 : before.get(w.id))
    }
    expect(left.wallIds.filter((id) => !right.wallIds.includes(id)).every((id) => after.get(id) === 2700)).toBe(true)
  })

  it('a wall in no room takes the floor height', () => {
    const p = ok(projectOf(polygonFloor([[0, 0], [3000, 0], [3000, 3000], [0, 3000]], { id: 'f1' })), { type: 'addCorner', floorId: 'f1', corner: { id: 'x1', x: 5000, y: 0 } }, { type: 'addWall', floorId: 'f1', wall: { id: 'stub', from: 'c2', to: 'x1' } })
    expect(wallHeights(p.floors[0]!).get('stub')).toBe(2700)
  })

  it('a room keeps its height when a wall splits it in two: both halves keep it', () => {
    const f = polygonFloor([[0, 0], [6000, 0], [6000, 4000], [0, 4000]], { id: 'f1' })
    const room = deriveRooms(f)[0]!
    let p = ok(projectOf(f), { type: 'setRoomHeight', floorId: 'f1', roomId: room.id, value: 3100 })
    p = ok(
      p,
      { type: 'splitWall', wallId: 'w1', newCornerId: 'a', newWallId: 'w1b', at: { x: 3000, y: 0 } },
      { type: 'splitWall', wallId: 'w3', newCornerId: 'b', newWallId: 'w3b', at: { x: 3000, y: 4000 } },
      { type: 'addWall', floorId: 'f1', wall: { id: 'mid', from: 'a', to: 'b' } },
    )
    const rooms = deriveRooms(p.floors[0]!)
    expect(rooms).toHaveLength(2)
    for (const r of rooms) expect(p.floors[0]!.roomHeights[r.id]).toBe(3100)
    expect(Object.keys(p.floors[0]!.roomHeights)).toHaveLength(2)
    expect([...wallHeights(p.floors[0]!).values()].every((h) => h === 3100)).toBe(true)
  })

  it('a door taller than its room is refused, but fits a taller room', () => {
    const p0 = twoRooms()
    const right = deriveRooms(p0.floors[0]!).find((r) => r.polygon.some((v) => v.x === 6000))!
    const tall = { id: 'd1', kind: 'door' as const, anchorCorner: 'c3', offset: { value: 500, source: 'sketch' as const, confidence: 0, toleranceMm: 100, confirmed: false }, width: { value: 900, source: 'sketch' as const, confidence: 0, toleranceMm: 100, confirmed: false }, sill: 0, head: 3000 }
    expect(fails(p0, { type: 'addOpening', wallId: 'w3', opening: tall })).toMatch(/height/)
    const p = ok(p0, { type: 'setRoomHeight', floorId: 'f1', roomId: right.id, value: 3200 }, { type: 'addOpening', wallId: 'w3', opening: tall })
    expect(p.floors[0]!.walls.find((w) => w.id === 'w3')!.openings).toHaveLength(1)
  })
})

describe('room heights across merges and islands (review)', () => {
  const roomAt = (p: Project, x: number) => deriveRooms(p.floors[0]!).find((r) => r.polygon.some((q) => q.x === x))!
  const doorOnRight = { id: 'dd2', kind: 'door' as const, anchorCorner: 'c2', offset: { value: 1000, source: 'sketch' as const, confidence: 0.5, toleranceMm: 300, confirmed: false }, width: { value: 800, source: 'sketch' as const, confidence: 0.5, toleranceMm: 300, confirmed: false }, sill: 0, head: 3000 }

  for (const side of ['left', 'right'] as const) {
    it(`deleting the dividing wall keeps the ${side} room's raised height for the merged room`, () => {
      const p = twoRooms()
      const raised = side === 'left' ? roomAt(p, 0) : roomAt(p, 6000)
      const merged = ok(p, { type: 'setRoomHeight', floorId: 'f1', roomId: raised.id, value: 3200 }, { type: 'deleteWall', wallId: 'wm' })
      const f = merged.floors[0]!
      expect(Object.values(f.roomHeights)).toEqual([3200])
      expect([...wallHeights(f).values()].every((h) => h === 3200)).toBe(true)
    })
  }

  it('a door that needs the raised height does not block deleting another wall', () => {
    const p = twoRooms()
    const right = roomAt(p, 6000)
    const withDoor = ok(p, { type: 'setRoomHeight', floorId: 'f1', roomId: right.id, value: 3200 })
    const wallOnRight = withDoor.floors[0]!.walls.find((w) => right.wallIds.includes(w.id) && w.id !== 'wm')!
    const q = ok(withDoor, { type: 'addOpening', wallId: wallOnRight.id, opening: { ...doorOnRight, anchorCorner: wallOnRight.from } })
    expect(applyCommand(q, { type: 'deleteWall', wallId: 'wm' }).ok).toBe(true)
  })

  it('walls of an island inside a raised room are as tall as that room', () => {
    const outer = polygonFloor([[0, 0], [6000, 0], [6000, 6000], [0, 6000]])
    const island = polygonFloor([[2500, 2500], [3500, 2500], [3500, 3500], [2500, 3500]], { prefix: 'i' })
    const floor = { ...outer, corners: [...outer.corners, ...island.corners], walls: [...outer.walls, ...island.walls] }
    const p = projectOf(floor)
    const big = deriveRooms(floor).sort((a, b) => b.area - a.area)[0]!
    const f = ok(p, { type: 'setRoomHeight', floorId: 'f1', roomId: big.id, value: 3200 }).floors[0]!
    const h = wallHeights(f)
    for (const w of island.walls) expect(h.get(w.id)).toBe(3200)
  })
})

describe('reference points that were never set (review)', () => {
  it('a new floor has no reference point until one is chosen', () => {
    const p = ok(projectOf(polygonFloor([[0, 0], [1000, 0], [1000, 1000]])), { type: 'addFloor', floor: { id: 'f2', name: 'Two', elevation: 2900 } })
    expect(p.floors[1]!.referencePoint).toBeNull()
  })

  it('lining up is refused while either floor has no reference point, and names the floor', () => {
    const p = ok(projectOf({ ...polygonFloor([[0, 0], [1000, 0], [1000, 1000]]), referencePoint: null }), { type: 'addFloor', floor: { id: 'f2', name: 'Two', elevation: 2900 } }, { type: 'setReferencePoint', floorId: 'f2', x: 4500, y: 3300 })
    expect(fails(p, { type: 'alignFloor', floorId: 'f2', toFloorId: 'f1' })).toMatch(/reference point.*Ground floor/)
  })
})

describe('small refusals (review)', () => {
  it('a height for a room that does not exist is refused; clearing a stale one is allowed', () => {
    const p = twoRooms()
    expect(fails(p, { type: 'setRoomHeight', floorId: 'f1', roomId: 'r-nope', value: 3000 })).toMatch(/r-nope/)
    expect(applyCommand(p, { type: 'setRoomHeight', floorId: 'f1', roomId: 'r-nope', value: null }).ok).toBe(true)
  })

  it('two floors cannot share an elevation', () => {
    expect(fails(twoFloors(), { type: 'setFloor', floorId: 'f2', patch: { elevation: 0 } })).toMatch(/elevation/)
  })
})
