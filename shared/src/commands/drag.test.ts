// Review finding: dragging a corner of a measured plan left it verified, and exports then disagreed
// with the typed lengths. A drag that changes a measured value marks it to measure again.
import { describe, expect, it } from 'vitest'
import { applyCommand, type Command } from './index'
import { rectangle } from '../test-fixtures/build'
import { isVerified } from '../measure/loop'
import type { Project } from '../model/schema'

function run(p: Project, ...cmds: Command[]): Project {
  return cmds.reduce((q, c) => {
    const r = applyCommand(q, c)
    if (!r.ok) throw new Error(r.error)
    return r.project
  }, p)
}

const typedRect = () => run(rectangle(4000, 3000), ...['w1', 'w2', 'w3', 'w4'].map((wallId, i): Command => ({ type: 'setLength', wallId, value: i % 2 ? 3000 : 4000, source: 'typed' })))

describe('dragging a corner of a measured plan', () => {
  it('turns the walls it stretched into values to measure again, so the plan is no longer verified', () => {
    const before = typedRect()
    expect(isVerified(before.floors[0]!)).toBe(true)
    const f = run(before, { type: 'moveCorner', cornerId: 'c3', x: 4600, y: 3000 }).floors[0]!
    const w2 = f.walls.find((w) => w.id === 'w2')!
    const w3 = f.walls.find((w) => w.id === 'w3')!
    expect(w3.length).toMatchObject({ value: 4600, confirmed: false })
    expect(w2.length.confirmed).toBe(false)
    expect([...f.recheck].sort()).toEqual(['w2', 'w3'])
    expect(isVerified(f)).toBe(false)
  })

  it('a nudge within tolerance keeps the measured values', () => {
    const f = run(typedRect(), { type: 'moveCorner', cornerId: 'c3', x: 4002, y: 3000 }).floors[0]!
    expect(f.recheck).toEqual([])
    expect(f.walls.find((w) => w.id === 'w3')!.length).toMatchObject({ value: 4000, confirmed: true })
  })

  it('a measured diagonal the drag changes is doubted too', () => {
    const p = run(typedRect(), { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c1', b: 'c3', value: 5000, source: 'typed' } })
    const f = run(p, { type: 'moveCorner', cornerId: 'c3', x: 4600, y: 3000 }).floors[0]!
    expect(f.measurements).toEqual([])
    expect(f.recheck).toContain('c1~c3')
  })

  it('a wall cannot have both corners on the same spot', () => {
    expect(applyCommand(rectangle(4000, 3000), { type: 'moveCorner', cornerId: 'c2', x: 0, y: 0 }).ok).toBe(false)
    // the review's case: on a fully measured plan the confirmed length used to hide it
    expect(applyCommand(typedRect(), { type: 'moveCorner', cornerId: 'c2', x: 0, y: 0 }).ok).toBe(false)
  })
})
