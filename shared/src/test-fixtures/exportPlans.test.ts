import { describe, expect, it } from 'vitest'
import { EXPORT_PLANS } from './exportPlans'
import { deriveRooms } from '../rooms/rooms'

describe('export test plans', () => {
  it('build, and have the rooms the checklist expects', () => {
    const rooms = Object.fromEntries(Object.entries(EXPORT_PLANS).map(([k, make]) => [k, make().floors.map((f) => deriveRooms(f).length)]))
    expect(rooms).toEqual({ 'one-room': [1], 'two-floors': [2, 1], angled: [1], island: [2] })
  })

  it('lines the upper floor up on the stairwell corner', () => {
    const upper = EXPORT_PLANS['two-floors']!().floors.find((f) => f.id === 'f2')!
    expect(upper.corners.find((c) => c.id === 'uc3')).toMatchObject({ x: 5000, y: 5000 })
    expect(upper.corners.find((c) => c.id === 'uc1')).toMatchObject({ x: 0, y: 0 })
  })
})
