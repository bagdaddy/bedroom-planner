import { describe, expect, it } from 'vitest'
import { Box3 } from 'three'
import type { WallSolid } from '@designi/shared'
import { slabGeometry, wallGeometry } from './meshes'

const wall: WallSolid = {
  wallId: 'w1', start: { x: -50, y: 0 }, direction: { x: 1, y: 0 }, length: 4100, thickness: 100, baseZ: 2900, height: 2700,
  holes: [{ openingId: 'd1', kind: 'door', u0: 550, u1: 1350, z0: 0, z1: 2100 }],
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

  it('a wall along plan y runs along three z (the plan is seen from above)', () => {
    const g = wallGeometry({ ...wall, direction: { x: 0, y: 1 }, start: { x: 0, y: 0 }, holes: [] })
    const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never)
    expect(box.max.z).toBeCloseTo(4100, 6)
    expect(box.max.x - box.min.x).toBeCloseTo(100, 6)
  })

  it('a slab hangs below its floor level by its thickness', () => {
    const g = slabGeometry({ roomId: 'r', outline: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], holes: [], topZ: 2900, thickness: 200 })
    const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never)
    expect(box.max.y).toBeCloseTo(2900, 6)
    expect(box.min.y).toBeCloseTo(2700, 6)
    expect(box.max.z).toBeCloseTo(3000, 6)
  })
})
