// W2-5: storeys, walls, openings, doors, windows and rooms in IFC4, in millimetres.
import { describe, expect, it } from 'vitest'
import { ifcFile } from './ifc'
import { args, ofType, refsIn, stepEntities, type StepEntity } from './stepRead'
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

/** Ground 4000 × 3000 with a door and a window; upper floor "Antras aukštas" 2000 × 2000 at 2900. */
function house(): Project {
  const win = { ...door('win', 'c2', 1000, 1200), kind: 'window' as const, sill: 900, head: 2100 }
  const ground = polygonFloor([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], { id: 'f1' })
  const upper = { ...polygonFloor([[0, 0], [2000, 0], [2000, 2000], [0, 2000]], { id: 'f2', prefix: 'u' }), name: 'Antras aukštas', elevation: 2900 }
  return ok(projectOf(ground, upper), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 500) }, { type: 'addOpening', wallId: 'w2', opening: win })
}

const STAMP = '2026-12-30T00:00:00'
const text = () => ifcFile(house(), { timestamp: STAMP })

/** Entities related to `from` by relationship `rel`, where `from` is argument `a` and the others argument `b`. */
function related(es: Map<string, StepEntity>, rel: string, from: string, a: number, b: number): string[] {
  return ofType(es, rel).filter((r) => refsIn(args(r)[a]!).includes(from)).flatMap((r) => refsIn(args(r)[b]!))
}

describe('IFC export', () => {
  it('is IFC4 in millimetres, and every reference points at an entity in the file', () => {
    const t = text()
    expect(t).toContain("FILE_SCHEMA(('IFC4'));")
    const es = stepEntities(t)
    expect(ofType(es, 'IFCSIUNIT').some((u) => u.args.includes('.LENGTHUNIT.') && u.args.includes('.MILLI.') && u.args.includes('.METRE.'))).toBe(true)
    for (const e of es.values()) for (const r of refsIn(e.args)) expect(es.has(r), `${e.id} -> ${r}`).toBe(true)
  })

  it('has one storey per floor at its elevation, named as the floor (Lithuanian letters kept)', () => {
    const es = stepEntities(text())
    const storeys = ofType(es, 'IFCBUILDINGSTOREY').map((s) => [args(s)[2], Number(args(s)[9])])
    expect(storeys).toEqual([["'Ground floor'", 0], ["'Antras auk\\X2\\0161\\X0\\tas'", 2900]])
  })

  it('puts each wall in its own floor storey, at its height', () => {
    const es = stepEntities(text())
    const [ground, upper] = ofType(es, 'IFCBUILDINGSTOREY')
    const inStorey = (s: StepEntity) => related(es, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', s.id, 5, 4).filter((r) => es.get(r)!.type === 'IFCWALL')
    expect(inStorey(ground!)).toHaveLength(4)
    expect(inStorey(upper!)).toHaveLength(4)
    // each wall's body: wall -> product shape -> shape representation -> extruded solid depth
    const depthOf = (wall: StepEntity) => {
      const shape = es.get(args(wall)[6]!)!
      const rep = es.get(refsIn(args(shape)[2]!)[0]!)!
      return Number(args(es.get(refsIn(args(rep)[3]!)[0]!)!)[3])
    }
    expect(ofType(es, 'IFCWALL').map(depthOf)).toEqual(Array(8).fill(2700))
  })

  it('cuts each opening from its wall and fills it with its door or window', () => {
    const es = stepEntities(text())
    const openings = ofType(es, 'IFCOPENINGELEMENT')
    expect(openings).toHaveLength(2)
    const wallNames = (o: StepEntity) => ofType(es, 'IFCRELVOIDSELEMENT').filter((r) => args(r)[5] === o.id).map((r) => es.get(args(r)[4]!)!)
    for (const o of openings) expect(wallNames(o).map((w) => w.type)).toEqual(['IFCWALL'])
    const fillers = openings.flatMap((o) => ofType(es, 'IFCRELFILLSELEMENT').filter((r) => args(r)[4] === o.id).map((r) => es.get(args(r)[5]!)!.type))
    expect(fillers.sort()).toEqual(['IFCDOOR', 'IFCWINDOW'])
    const d = ofType(es, 'IFCDOOR')[0]!
    expect([Number(args(d)[8]), Number(args(d)[9])]).toEqual([2100, 800])
    const w = ofType(es, 'IFCWINDOW')[0]!
    expect([Number(args(w)[8]), Number(args(w)[9])]).toEqual([1200, 1200])
  })

  it('has a space per room, aggregated into its storey', () => {
    const p = house()
    const es = stepEntities(text())
    const spaces = ofType(es, 'IFCSPACE')
    expect(spaces).toHaveLength(p.floors.reduce((n, f) => n + deriveRooms(f).length, 0))
    const ground = ofType(es, 'IFCBUILDINGSTOREY')[0]!
    expect(related(es, 'IFCRELAGGREGATES', ground.id, 4, 5).filter((r) => es.get(r)!.type === 'IFCSPACE')).toHaveLength(1)
  })

  it('is not mirrored: the wall from plan (0,0) to (4000,0) points along +x, the floor runs to -y', () => {
    const es = stepEntities(text())
    const points = ofType(es, 'IFCCARTESIANPOINT').map((p) => p.args)
    // the corner at plan (4000, 3000) is at CAD (4000, -3000) in a space outline
    expect(points).toContain('(4000.,-3000.)')
    expect(points).not.toContain('(4000.,3000.)')
  })

  it('gives the same file, ids included, for the same plan', () => {
    expect(text()).toBe(text())
    const ids = ofType(stepEntities(text()), 'IFCWALL').map((w) => args(w)[0])
    expect(new Set(ids).size).toBe(8)
  })
})

describe('IFC rooms with islands (review)', () => {
  it('a room around an island is a space with a void, so spaces do not overlap', () => {
    const outer = polygonFloor([[0, 0], [6000, 0], [6000, 6000], [0, 6000]])
    const island = polygonFloor([[2500, 2500], [3500, 2500], [3500, 3500], [2500, 3500]], { prefix: 'i' })
    const p = projectOf({ ...outer, corners: [...outer.corners, ...island.corners], walls: [...outer.walls, ...island.walls] })
    const es = stepEntities(ifcFile(p, { timestamp: STAMP }))
    expect(ofType(es, 'IFCSPACE')).toHaveLength(2)
    expect(ofType(es, 'IFCARBITRARYPROFILEDEFWITHVOIDS')).toHaveLength(1)
  })
})
