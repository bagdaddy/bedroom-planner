import { describe, expect, it } from 'vitest'
import { deriveRooms, roomIdFor } from './rooms'
import { polygonFloor, rectangle, type Pt } from '../test-fixtures/build'
import { applyCommand } from '../commands'
import type { Floor } from '../model/schema'

const M2 = 1_000_000

function merge(a: Floor, b: Floor): Floor {
  return { ...a, corners: [...a.corners, ...b.corners], walls: [...a.walls, ...b.walls] }
}

describe('deriveRooms', () => {
  it('a rectangle is one room with the hand-calculated areas', () => {
    const rooms = deriveRooms(rectangle(4000, 3000).floors[0]!)
    expect(rooms).toHaveLength(1)
    const r = rooms[0]!
    expect(r.area).toBeCloseTo(12 * M2, 0)
    // walls 100 mm thick on the centreline: inner faces 3900 x 2900
    expect(r.netArea).toBeCloseTo(3900 * 2900, 0)
    expect([...r.wallIds].sort()).toEqual(['w1', 'w2', 'w3', 'w4'])
    expect(r.perimeter).toBeCloseTo(14000, 6)
  })

  it('an L-shape', () => {
    const L: Pt[] = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000]]
    const rooms = deriveRooms(polygonFloor(L))
    expect(rooms).toHaveLength(1)
    // 6x3 + 3x2 = 24 m²
    expect(rooms[0]!.area).toBeCloseTo(24 * M2, 0)
    // inner faces: (5900 x 2900) + (2900 x 2000)
    expect(rooms[0]!.netArea).toBeCloseTo(5900 * 2900 + 2900 * 2000, 0)
  })

  it('a room inside a room subtracts the inner room from the outer one', () => {
    const outer = polygonFloor([[0, 0], [6000, 0], [6000, 5000], [0, 5000]])
    const inner = polygonFloor([[2000, 2000], [3000, 2000], [3000, 3000], [2000, 3000]], { prefix: 'i' })
    const rooms = deriveRooms(merge(outer, inner))
    expect(rooms).toHaveLength(2)
    const big = rooms.find((r) => r.wallIds.includes('w1'))!
    const small = rooms.find((r) => r.wallIds.includes('iw1'))!
    expect(small.area).toBeCloseTo(1 * M2, 0)
    expect(big.area).toBeCloseTo(30 * M2 - 1 * M2, 0)
    expect(small.netArea).toBeCloseTo(900 * 900, 0)
    expect(big.netArea).toBeCloseTo(5900 * 4900 - 1100 * 1100, 0)
    expect(big.holes).toHaveLength(1)
  })

  it('two rooms sharing a wall', () => {
    const base = rectangle(6000, 3000)
    let r = applyCommand(base, { type: 'splitWall', wallId: 'w1', newCornerId: 'a', newWallId: 'w1b', at: { x: 2000, y: 0 } })
    if (!r.ok) throw new Error(r.error)
    r = applyCommand(r.project, { type: 'splitWall', wallId: 'w3', newCornerId: 'b', newWallId: 'w3b', at: { x: 2000, y: 3000 } })
    if (!r.ok) throw new Error(r.error)
    r = applyCommand(r.project, { type: 'addWall', floorId: 'f1', wall: { id: 'mid', from: 'a', to: 'b' } })
    if (!r.ok) throw new Error(r.error)
    const rooms = deriveRooms(r.project.floors[0]!)
    expect(rooms).toHaveLength(2)
    expect(rooms.map((x) => Math.round(x.area / M2)).sort()).toEqual([12, 6])
    expect(rooms.every((x) => x.wallIds.includes('mid'))).toBe(true)
    expect(rooms[0]!.id).not.toBe(rooms[1]!.id)
  })

  it('ignores open chains and dangling walls', () => {
    const floor = rectangle(4000, 3000).floors[0]!
    const open: Floor = { ...floor, walls: floor.walls.slice(0, 3) }
    expect(deriveRooms(open)).toHaveLength(0)
    let r = applyCommand(rectangle(4000, 3000), { type: 'addCorner', floorId: 'f1', corner: { id: 'x', x: 2000, y: 1500 } })
    if (!r.ok) throw new Error(r.error)
    r = applyCommand(r.project, { type: 'addWall', floorId: 'f1', wall: { id: 'stub', from: 'c1', to: 'x' } })
    if (!r.ok) throw new Error(r.error)
    const rooms = deriveRooms(r.project.floors[0]!)
    expect(rooms).toHaveLength(1)
    expect(rooms[0]!.area).toBeCloseTo(12 * M2, 0)
    expect(rooms[0]!.netArea).toBeCloseTo(3900 * 2900, 0)
  })

  it('a dangling wall from the middle of the loop order still leaves the net area right', () => {
    let r = applyCommand(rectangle(4000, 3000), { type: 'addCorner', floorId: 'f1', corner: { id: 'x', x: 2000, y: 1500 } })
    if (!r.ok) throw new Error(r.error)
    r = applyCommand(r.project, { type: 'addWall', floorId: 'f1', wall: { id: 'stub', from: 'c3', to: 'x' } })
    if (!r.ok) throw new Error(r.error)
    expect(deriveRooms(r.project.floors[0]!)[0]!.netArea).toBeCloseTo(3900 * 2900, 0)
  })

  it('room ids stay the same when a corner moves', () => {
    const p = rectangle(4000, 3000)
    const before = deriveRooms(p.floors[0]!)[0]!.id
    const r = applyCommand(p, { type: 'moveCorner', cornerId: 'c3', x: 4500, y: 3200 })
    if (!r.ok) throw new Error(r.error)
    expect(deriveRooms(r.project.floors[0]!)[0]!.id).toBe(before)
  })

  it('room id depends only on the set of boundary walls', () => {
    expect(roomIdFor(['w2', 'w1', 'w3'])).toBe(roomIdFor(['w3', 'w1', 'w2']))
    expect(roomIdFor(['w1', 'w2'])).not.toBe(roomIdFor(['w1', 'w3']))
    expect(roomIdFor(['w1'])).toMatch(/^r-[0-9a-z]+$/)
  })

  it('works the same in either drawing direction', () => {
    const cw = polygonFloor([[0, 0], [0, 3000], [4000, 3000], [4000, 0]])
    const rooms = deriveRooms(cw)
    expect(rooms).toHaveLength(1)
    expect(rooms[0]!.area).toBeCloseTo(12 * M2, 0)
  })
})
