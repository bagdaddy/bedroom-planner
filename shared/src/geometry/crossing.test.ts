import { describe, expect, it } from 'vitest'
import { crossingWalls, segmentsCross } from './crossing'
import { rectangle } from '../test-fixtures/build'

describe('crossing', () => {
  it('two segments that cross in their middles cross; touching ends or parallel do not', () => {
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(true)
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 })).toBe(false)
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBe(false)
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 10 })).toBe(false)
  })

  it('a rectangle has no crossing walls; a wall drawn across it crosses two', () => {
    const f = rectangle(4000, 3000).floors[0]!
    expect(crossingWalls(f)).toEqual([])
    const across = {
      ...f,
      corners: [...f.corners, { ...f.corners[0]!, id: 'x1', x: 2000, y: -500 }, { ...f.corners[0]!, id: 'x2', x: 2000, y: 3500 }],
      walls: [...f.walls, { ...f.walls[0]!, id: 'wx', from: 'x1', to: 'x2' }],
    }
    expect(crossingWalls(across).map(([a, b]) => [a, b].sort().join('|')).sort()).toEqual(['w1|wx', 'w3|wx'])
  })
})
