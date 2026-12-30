import { describe, expect, it } from 'vitest'
import { applyCommand, type Floor, type Project } from '@designi/shared'
import { OPENING_DEFAULTS, planOpeningTap } from './openingTool'

function rectProject(): Project {
  const c = (id: string, x: number, y: number) => ({ id, x, y, angle: { value: 90, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false } })
  const w = (id: string, from: string, to: string, len: number) => ({ id, from, to, length: { value: len, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false }, thickness: { value: 100, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false }, carriesFurniture: false, openings: [] })
  const floor: Floor = {
    id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, roomHeights: {}, measurements: [], anchorCornerIds: [], recheck: [],
    corners: [c('c1', 0, 0), c('c2', 4000, 0), c('c3', 4000, 3000), c('c4', 0, 3000)],
    walls: [w('w1', 'c1', 'c2', 4000), w('w2', 'c2', 'c3', 3000), w('w3', 'c3', 'c4', 4000), w('w4', 'c4', 'c1', 3000)],
  }
  return { id: 'p', name: 'x', startedFrom: 'sketch', floors: [floor] }
}

const ids = () => {
  let n = 0
  return (k: string) => `${k}${++n}`
}

describe('planOpeningTap', () => {
  it('a tap on a wall centres a door there, measured from the nearer corner', () => {
    const p = rectProject()
    const cmd = planOpeningTap(p.floors[0]!, { x: 1000, y: 20 }, 150, 'door', ids())
    expect(cmd).not.toBeNull()
    const r = applyCommand(p, cmd!)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const d = r.project.floors[0]!.walls[0]!.openings[0]!
    expect(d).toMatchObject({ kind: 'door', anchorCorner: 'c1', sill: 0, head: OPENING_DEFAULTS.door.head })
    expect(d.offset.value).toBeCloseTo(1000 - OPENING_DEFAULTS.door.width / 2, 6)
    expect(d.width.value).toBe(OPENING_DEFAULTS.door.width)
  })

  it('a window near the far end anchors to that corner and gets a sill', () => {
    const cmd = planOpeningTap(rectProject().floors[0]!, { x: 3200, y: 0 }, 150, 'window', ids())
    if (cmd?.type !== 'addOpening') throw new Error('expected addOpening')
    expect(cmd.opening.anchorCorner).toBe('c2')
    expect(cmd.opening.sill).toBe(OPENING_DEFAULTS.window.sill)
    expect(cmd.opening.offset.value).toBeCloseTo(800 - OPENING_DEFAULTS.window.width / 2, 6)
  })

  it('a tap close to a corner is pulled inside the wall', () => {
    const cmd = planOpeningTap(rectProject().floors[0]!, { x: 100, y: 0 }, 50, 'door', ids())
    if (cmd?.type !== 'addOpening') throw new Error('expected addOpening')
    expect(cmd.opening.offset.value).toBe(0)
  })

  it('a tap on empty floor, or a wall too short for the opening, does nothing', () => {
    expect(planOpeningTap(rectProject().floors[0]!, { x: 2000, y: 1500 }, 150, 'door', ids())).toBeNull()
  })
})
