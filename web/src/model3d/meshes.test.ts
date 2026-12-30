import { describe, expect, it } from 'vitest'
import { Box3 } from 'three'
import type { WallSolid } from '@designi/shared'
import { slabGeometry, wallGeometry } from './meshes'

/** Wall 1 of a 4000 × 3000 room with 100 mm walls: mitred to the outer corners (-50, -50) and (4050, -50). */
const wall: WallSolid = {
  wallId: 'w1', start: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, length: 4000, thickness: 100, baseZ: 2900, height: 2700,
  outline: [{ x: -50, y: -50 }, { x: 4050, y: -50 }, { x: 4000, y: 0 }, { x: 3950, y: 50 }, { x: 50, y: 50 }, { x: 0, y: 0 }],
  holes: [{ openingId: 'd1', kind: 'door', u0: 500, u1: 1300, z0: 0, z1: 2100 }],
}

describe('3D meshes', () => {
  it('a wall sits on its floor, along its centreline, as thick as it is', () => {
    const g = wallGeometry(wall)
    const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never)
    expect(box.min.x).toBeCloseTo(-50, 6)
    expect(box.max.x).toBeCloseTo(4050, 6)
    expect(box.min.y).toBeCloseTo(2900, 6)
    expect(box.max.y).toBeCloseTo(5600, 6)
    expect(box.min.z).toBeCloseTo(-50, 6)
    expect(box.max.z).toBeCloseTo(50, 6)
  })

  it('plan y becomes three z, not mirrored (the plan is seen from above)', () => {
    const g = wallGeometry({ ...wall, outline: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 4000 }, { x: 0, y: 4000 }], holes: [] })
    const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never)
    expect([box.min.z, box.max.z]).toEqual([0, 4000])
    expect([box.min.x, box.max.x]).toEqual([0, 100])
  })

  it('faces point outwards: the solid has positive signed volume', () => {
    const g = wallGeometry({ ...wall, holes: [] }).toNonIndexed()
    const pos = g.getAttribute('position')
    let v = 0
    for (let i = 0; i < pos.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)])
      v += (a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)) / 6
    }
    expect(v).toBeGreaterThan(0)
  })

  it('a slab hangs below its floor level by its thickness', () => {
    const g = slabGeometry({ roomId: 'r', outline: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], holes: [], topZ: 2900, thickness: 200 })
    const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never)
    expect(box.max.y).toBeCloseTo(2900, 6)
    expect(box.min.y).toBeCloseTo(2700, 6)
    expect(box.max.z).toBeCloseTo(3000, 6)
  })
})
