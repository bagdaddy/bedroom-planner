// W2-4: one 2D plan per floor, layers by element type, millimetres, true scale, not mirrored.
import { describe, expect, it } from 'vitest'
import { DXF_LAYERS, dxfPlan } from './dxfPlan'
import { entities, headerVar, layerNames, num } from './dxfRead'
import { door, polygonFloor, projectOf } from '../test-fixtures/build'
import { applyCommand, type Command } from '../commands'
import type { Project } from '../model/schema'

function ok(p: Project, ...cmds: Command[]): Project {
  return cmds.reduce((q, c) => {
    const r = applyCommand(q, c)
    if (!r.ok) throw new Error(r.error)
    return r.project
  }, p)
}

/** 4000 × 3000 (plan y down): c1 (0,0) c2 (4000,0) c3 (4000,3000) c4 (0,3000); door on w1 500 from c1. */
function flat(): Project {
  const window = { ...door('win', 'c2', 1000, 1200), kind: 'window' as const, sill: 900, head: 2100 }
  return ok(
    projectOf(polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])),
    { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 500) },
    { type: 'addOpening', wallId: 'w2', opening: window },
  )
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5

describe('DXF plan export', () => {
  it('is in millimetres, with one layer per element type', () => {
    const text = dxfPlan(flat(), 'f1')
    expect(headerVar(text, '$INSUNITS')).toBe('4')
    expect(layerNames(text)).toEqual(expect.arrayContaining(Object.values(DXF_LAYERS)))
  })

  it('has a centreline per wall, as long as the wall in the model', () => {
    const p = flat()
    const lines = entities(dxfPlan(p, 'f1')).filter((e) => e.type === 'LINE' && e.layer === DXF_LAYERS.centreline)
    const lengths = lines.map((l) => Math.hypot(num(l, 11) - num(l, 10), num(l, 21) - num(l, 20))).sort((a, b) => a - b)
    const model = p.floors[0]!.walls.map((w) => w.length.value).sort((a, b) => a - b)
    expect(lengths).toHaveLength(4)
    lengths.forEach((l, i) => expect(near(l, model[i]!)).toBe(true))
  })

  it('is not mirrored: plan y runs down the screen, CAD y runs up', () => {
    const lines = entities(dxfPlan(flat(), 'f1')).filter((e) => e.layer === DXF_LAYERS.centreline)
    const ys = lines.flatMap((l) => [num(l, 20), num(l, 21)])
    // plan (0, 3000) is below plan (0, 0) on screen, so it must be below in CAD too
    expect(Math.max(...ys)).toBeCloseTo(0, 6)
    expect(Math.min(...ys)).toBeCloseTo(-3000, 6)
  })

  it('leaves a gap in the wall at the door, with the door swing hinged at its anchored end', () => {
    const es = entities(dxfPlan(flat(), 'f1'))
    // wall faces along w1 (CAD y = ±50) never cross the door span x 500..1300
    const faces = es.filter((e) => e.type === 'LINE' && e.layer === DXF_LAYERS.wall && near(num(e, 20), num(e, 21)) && Math.abs(num(e, 20)) <= 50.5)
    expect(faces.length).toBeGreaterThan(0)
    for (const f of faces) {
      const a = Math.min(num(f, 10), num(f, 11))
      const b = Math.max(num(f, 10), num(f, 11))
      expect(b <= 500.5 || a >= 1299.5).toBe(true)
    }
    const arc = es.find((e) => e.type === 'ARC' && e.layer === DXF_LAYERS.door)!
    expect(num(arc, 40)).toBeCloseTo(800, 6)
    expect(near(num(arc, 10), 500)).toBe(true)
    expect(es.some((e) => e.layer === DXF_LAYERS.window)).toBe(true)
  })

  it('mitres corners: outer faces meet at the outer corner, no face line crosses another wall', () => {
    const es = entities(dxfPlan(flat(), 'f1')).filter((e) => e.type === 'LINE' && e.layer === DXF_LAYERS.wall)
    const ends = es.flatMap((e) => [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]])
    const has = (x: number, y: number) => ends.some(([a, b]) => near(a!, x) && near(b!, y))
    // walls 100 thick: outer corner of c1 at (-50, 50), inner at (50, -50) in CAD
    expect(has(-50, 50)).toBe(true)
    expect(has(50, -50)).toBe(true)
    expect(ends.every(([x, y]) => x! >= -50.5 && x! <= 4050.5 && y! <= 50.5 && y! >= -3050.5)).toBe(true)
  })

  it('draws only the asked floor, and keeps Lithuanian names', () => {
    const upper = { ...polygonFloor([[0, 0], [2000, 0], [2000, 2000], [0, 2000]], { id: 'f2', prefix: 'u' }), name: 'Antras aukštas', elevation: 2900 }
    const p = { ...flat(), floors: [...flat().floors, upper] }
    const es = entities(dxfPlan(p, 'f2'))
    expect(es.filter((e) => e.layer === DXF_LAYERS.centreline)).toHaveLength(4)
    expect(es.some((e) => e.type === 'TEXT' && e.codes.get(1)?.[0]?.includes('Antras aukštas'))).toBe(true)
  })
})

describe('DXF rooms with islands (review)', () => {
  it('draws the island as a hole of the room around it', () => {
    const outer = polygonFloor([[0, 0], [6000, 0], [6000, 6000], [0, 6000]])
    const island = polygonFloor([[2500, 2500], [3500, 2500], [3500, 3500], [2500, 3500]], { prefix: 'i' })
    const p = projectOf({ ...outer, corners: [...outer.corners, ...island.corners], walls: [...outer.walls, ...island.walls] })
    const outlines = entities(dxfPlan(p, 'f1')).filter((e) => e.type === 'LWPOLYLINE' && e.layer === DXF_LAYERS.room)
    // outer room, its hole, and the island room itself
    expect(outlines).toHaveLength(3)
  })
})
