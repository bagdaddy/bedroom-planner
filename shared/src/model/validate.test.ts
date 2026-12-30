import { describe, expect, it } from 'vitest'
import { validateProject, parseProject, ModelValidationError } from './validate'
import { door, rectangle } from '../test-fixtures/build'
import type { Project } from './schema'
import { dim } from './dim'

/** Deep copy then let the test change it, so fixtures stay untouched. */
function broken(edit: (p: Project) => void): unknown {
  const copy = structuredClone(rectangle(4000, 3000))
  edit(copy)
  return copy
}

function rulesOf(input: unknown): string[] {
  const result = validateProject(input)
  return result.ok ? [] : result.issues.map((i) => i.rule)
}

describe('validateProject', () => {
  it('accepts a valid rectangle', () => {
    const result = validateProject(rectangle(4000, 3000))
    expect(result.ok).toBe(true)
  })

  it('accepts a diagonal measurement and an anchor', () => {
    const input = broken((p) => {
      p.floors[0]!.measurements.push({ id: 'm1', a: 'c1', b: 'c3', value: dim(5000, 'typed') })
      p.floors[0]!.anchorCornerIds = ['c1']
    })
    expect(validateProject(input).ok).toBe(true)
  })

  it('loads an older floor with no measurements list', () => {
    const input = broken((p) => { delete (p.floors[0] as { measurements?: unknown }).measurements })
    const r = validateProject(input)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.project.floors[0]!.measurements).toEqual([])
  })

  it('accepts a wall with an opening that fits', () => {
    const input = broken((p) => {
      p.floors[0]!.walls[0]!.openings.push(door('o1', 'c1', 500))
    })
    expect(validateProject(input).ok).toBe(true)
  })

  it('rejects a shape error with the path in the message', () => {
    const result = validateProject(broken((p) => {
      ;(p.floors[0]!.walls[0] as { length: unknown }).length = 'long'
    }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]!.rule).toBe('shape')
    expect(result.issues[0]!.path).toContain('floors.0.walls.0.length')
  })

  it.each([
    ['confidence above 1', (p: Project) => { p.floors[0]!.walls[0]!.length.confidence = 1.2 }, 'shape'],
    ['negative tolerance', (p: Project) => { p.floors[0]!.walls[0]!.length.toleranceMm = -1 }, 'shape'],
    ['unknown source', (p: Project) => { (p.floors[0]!.walls[0]!.length as { source: string }).source = 'guess' }, 'shape'],
    ['zero wall length', (p: Project) => { p.floors[0]!.walls[0]!.length.value = 0 }, 'wall-length-positive'],
    ['zero thickness', (p: Project) => { p.floors[0]!.walls[0]!.thickness.value = 0 }, 'wall-thickness-positive'],
    ['angle out of range', (p: Project) => { p.floors[0]!.corners[0]!.angle.value = 360 }, 'angle-range'],
    ['confirmed sketch value', (p: Project) => { p.floors[0]!.walls[0]!.length.confirmed = true }, 'confirmed-needs-measurement'],
    ['duplicate corner id', (p: Project) => { p.floors[0]!.corners[1]!.id = 'c1' }, 'unique-id'],
    ['duplicate wall id', (p: Project) => { p.floors[0]!.walls[1]!.id = 'w1' }, 'unique-id'],
    ['wall to a missing corner', (p: Project) => { p.floors[0]!.walls[0]!.to = 'nope' }, 'wall-corner-exists'],
    ['wall from and to the same corner', (p: Project) => { p.floors[0]!.walls[0]!.to = 'c1' }, 'wall-distinct-corners'],
    ['two walls on the same corner pair', (p: Project) => {
      const w = p.floors[0]!.walls[0]!
      p.floors[0]!.walls.push({ ...structuredClone(w), id: 'w9', from: w.to, to: w.from })
    }, 'wall-duplicate'],
    ['opening anchored off its wall', (p: Project) => { p.floors[0]!.walls[0]!.openings.push(door('o1', 'c3', 500)) }, 'opening-anchor'],
    ['opening past the wall end', (p: Project) => { p.floors[0]!.walls[0]!.openings.push(door('o1', 'c1', 3500)) }, 'opening-fits'],
    ['opening with zero width', (p: Project) => { p.floors[0]!.walls[0]!.openings.push(door('o1', 'c1', 500, 0)) }, 'opening-width-positive'],
    ['sill above head', (p: Project) => {
      p.floors[0]!.walls[0]!.openings.push({ ...door('o1', 'c1', 500), sill: 2200, head: 2100 })
    }, 'opening-sill-below-head'],
    ['head above wall height', (p: Project) => {
      p.floors[0]!.walls[0]!.openings.push({ ...door('o1', 'c1', 500), head: 2800 })
    }, 'opening-within-height'],
    ['duplicate opening id', (p: Project) => {
      p.floors[0]!.walls[0]!.openings.push(door('o1', 'c1', 100), door('o1', 'c1', 2000))
    }, 'unique-id'],
    ['zero wall height', (p: Project) => { p.floors[0]!.wallHeight = 0 }, 'floor-height-positive'],
    ['negative room height', (p: Project) => { p.floors[0]!.roomHeights['r1'] = -5 }, 'floor-height-positive'],
    ['empty floor name', (p: Project) => { p.floors[0]!.name = ' ' }, 'floor-name'],
    ['negative slab', (p: Project) => { p.floors[0]!.slabThickness = -1 }, 'shape'],
    ['duplicate floor id', (p: Project) => { p.floors.push({ ...structuredClone(p.floors[0]!), corners: [], walls: [] }) }, 'unique-id'],
    ['snap with a bad target', (p: Project) => { p.floors[0]!.corners[0]!.snap = { to: 60, drawn: 61 } }, 'snap-target'],
    ['measurement to a missing corner', (p: Project) => { p.floors[0]!.measurements.push({ id: 'm1', a: 'c1', b: 'zz', value: dim(5000, 'typed') }) }, 'measurement-corner-exists'],
    ['measurement between one corner', (p: Project) => { p.floors[0]!.measurements.push({ id: 'm1', a: 'c1', b: 'c1', value: dim(5000, 'typed') }) }, 'measurement-distinct-corners'],
    ['measurement with zero value', (p: Project) => { p.floors[0]!.measurements.push({ id: 'm1', a: 'c1', b: 'c3', value: dim(0, 'typed') }) }, 'measurement-positive'],
    ['measurement id clashing with a wall', (p: Project) => { p.floors[0]!.measurements.push({ id: 'w1', a: 'c1', b: 'c3', value: dim(5000, 'typed') }) }, 'unique-id'],
    ['anchor on a missing corner', (p: Project) => { p.floors[0]!.anchorCornerIds = ['zz'] }, 'anchor-exists'],
    ['typed angle at a three-wall corner', (p: Project) => {
      const f = p.floors[0]!
      f.corners.push({ id: 'c9', x: 2000, y: 1500, angle: dim(90, 'sketch') })
      f.walls.push({ ...structuredClone(f.walls[0]!), id: 'w9', from: 'c1', to: 'c9', openings: [] })
      f.corners[0]!.angle = dim(90, 'typed')
    }, 'angle-typed-two-walls'],
  ])('rejects %s', (_name, edit, rule) => {
    expect(rulesOf(broken(edit))).toContain(rule)
  })

  it('reports every issue, not just the first', () => {
    const rules = rulesOf(broken((p) => {
      p.floors[0]!.walls[0]!.to = 'nope'
      p.floors[0]!.wallHeight = 0
    }))
    expect(rules).toEqual(expect.arrayContaining(['wall-corner-exists', 'floor-height-positive']))
  })

  it('gives each issue a readable message', () => {
    const result = validateProject(broken((p) => { p.floors[0]!.walls[0]!.to = 'nope' }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]!.message).toMatch(/w1.*nope/)
  })
})

describe('parseProject', () => {
  it('returns the project when valid', () => {
    const p = rectangle(4000, 3000)
    expect(parseProject(p)).toEqual(p)
  })

  it('throws a ModelValidationError listing the issues', () => {
    const bad = broken((p) => { p.floors[0]!.walls[0]!.to = 'nope' })
    expect(() => parseProject(bad)).toThrow(ModelValidationError)
    expect(() => parseProject(bad)).toThrow(/wall-corner-exists/)
  })

  it('round-trips through JSON', () => {
    const p = rectangle(4000, 3000)
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})
