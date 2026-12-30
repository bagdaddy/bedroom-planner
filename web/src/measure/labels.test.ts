import { describe, expect, it } from 'vitest'
import type { Floor } from '@designi/shared'
import { causeLabel, contradictionText, wallLabel } from './labels'

const d = (value: number) => ({ value, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false })
const floor: Floor = {
  id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, roomHeights: {}, measurements: [], anchorCornerIds: [], recheck: [],
  corners: ['c1', 'c2', 'c3'].map((id, i) => ({ id, x: i * 1000, y: 0, angle: d(90) })),
  walls: [
    { id: 'w-8fdec1b7', from: 'c1', to: 'c2', length: d(1000), thickness: d(100), carriesFurniture: false, openings: [] },
    { id: 'w-12ab', from: 'c2', to: 'c3', length: d(1000), thickness: d(100), carriesFurniture: false, openings: [] },
  ],
}

describe('labels', () => {
  it('names walls by number, never by id', () => {
    expect(wallLabel(floor, 'w-12ab')).toBe('Wall 2')
    const text = causeLabel({ kind: 'typo', target: 'length', id: 'w-8fdec1b7', impliedValue: 4490 }, floor, false)
    expect(text).toContain('Wall 1')
    expect(text).not.toContain('w-')
  })

  it('a typo in the value just typed, a measurement and corners all read without ids', () => {
    expect(causeLabel({ kind: 'typo', target: 'measurement', id: 'm-preview', impliedValue: 5000 }, floor, true)).toMatch(/^I typed it wrong/)
    expect(causeLabel({ kind: 'typo', target: 'measurement', id: 'm-9', impliedValue: 5000 }, floor, false)).not.toContain('m-9')
    expect(causeLabel({ kind: 'not-square', cornerIds: ['c1', 'c2'], askDiagonal: { a: 'c1', b: 'c3' } }, floor, false)).toContain('wall 1')
    expect(causeLabel({ kind: 'not-square', cornerIds: ['c2'], askDiagonal: { a: 'c1', b: 'c3' } }, floor, false)).toContain('walls 1 and 2')
  })

  it('the conflict line names measured walls by number and never shows ids', () => {
    const typed = { ...floor, walls: floor.walls.map((w) => ({ ...w, length: { ...w.length, source: 'typed' as const, confirmed: true } })) }
    const text = contradictionText({ message: 'wall w-8fdec1b7 (1000 mm)', involved: [{ kind: 'length', id: 'w-8fdec1b7', residual: 3 }, { kind: 'measurement', id: 'm-preview', residual: 3 }], causes: [] }, typed)
    expect(text).toContain('Wall 1')
    expect(text).not.toMatch(/w-|m-preview/)
  })
})
