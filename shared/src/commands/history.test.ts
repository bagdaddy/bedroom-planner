import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { createHistory, execute, redo, undo, canUndo, canRedo } from './history'
import type { Command } from './index'
import { rectangle } from '../test-fixtures/build'
import type { Project } from '../model/schema'

describe('history', () => {
  it('undo and redo one command', () => {
    const h0 = createHistory(rectangle(4000, 3000))
    const r = execute(h0, { type: 'moveCorner', cornerId: 'c3', x: 4500, y: 3000 })
    if (!r.ok) throw new Error(r.error)
    expect(canUndo(r.history)).toBe(true)
    const back = undo(r.history)
    expect(back.present).toBe(h0.present)
    expect(canRedo(back)).toBe(true)
    expect(redo(back).present).toBe(r.history.present)
  })

  it('a failed command leaves history untouched', () => {
    const h0 = createHistory(rectangle(4000, 3000))
    const r = execute(h0, { type: 'deleteWall', wallId: 'nope' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.history).toBe(h0)
  })

  it('a new command clears the redo stack', () => {
    const h0 = createHistory(rectangle(4000, 3000))
    const r1 = execute(h0, { type: 'renameProject', name: 'A' })
    if (!r1.ok) throw new Error(r1.error)
    const back = undo(r1.history)
    const r2 = execute(back, { type: 'renameProject', name: 'B' })
    if (!r2.ok) throw new Error(r2.error)
    expect(canRedo(r2.history)).toBe(false)
  })

  it('freezes the starting project so nothing can change it outside a command', () => {
    const h0 = createHistory(rectangle(4000, 3000))
    expect(Object.isFrozen(h0.present.floors[0]!.walls[0]!.length)).toBe(true)
  })

  it('undo and redo at the ends are no-ops', () => {
    const h0 = createHistory(rectangle(4000, 3000))
    expect(undo(h0)).toBe(h0)
    expect(redo(h0)).toBe(h0)
  })

  it('keeps the label of each step', () => {
    const r = execute(createHistory(rectangle(4000, 3000)), { type: 'moveCorner', cornerId: 'c3', x: 4500, y: 3000 })
    if (!r.ok) throw new Error(r.error)
    expect(r.history.past[0]!.label).toBe('Move corner')
  })
})

/** Commands that are valid most of the time on whatever the current project is. */
function commandFor(p: Project, pick: number, n: number): Command {
  const f = p.floors[0]!
  const c = f.corners[pick % Math.max(1, f.corners.length)]
  const w = f.walls[pick % Math.max(1, f.walls.length)]
  switch (pick % 6) {
    case 0:
      return c ? { type: 'moveCorner', cornerId: c.id, x: c.x + n, y: c.y - n } : { type: 'renameProject', name: `n${n}` }
    case 1:
      return { type: 'addCorner', floorId: f.id, corner: { id: `k${pick}-${n}-${f.corners.length}`, x: n * 10, y: pick * 10 } }
    case 2:
      return w ? { type: 'setLength', wallId: w.id, value: 1000 + n, source: 'typed' } : { type: 'renameProject', name: `n${n}` }
    case 3:
      return w ? { type: 'deleteWall', wallId: w.id } : { type: 'renameProject', name: `n${n}` }
    case 4:
      return w ? { type: 'setCarriesFurniture', wallId: w.id, value: n % 2 === 0 } : { type: 'renameProject', name: `n${n}` }
    default:
      return c ? { type: 'deleteCorner', cornerId: c.id } : { type: 'renameProject', name: `n${n}` }
  }
}

describe('history properties', () => {
  it('any command sequence undoes back to the start and redoes to the end', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.nat(50), fc.integer({ min: 1, max: 500 })), { maxLength: 40 }), (steps) => {
        const start = createHistory(rectangle(4000, 3000))
        let h = start
        for (const [pick, n] of steps) {
          const r = execute(h, commandFor(h.present, pick, n))
          h = r.history
        }
        const end = h.present
        const applied = h.past.length
        let u = h
        for (let i = 0; i < applied; i++) u = undo(u)
        expect(u.present).toEqual(start.present)
        let r = u
        for (let i = 0; i < applied; i++) r = redo(r)
        expect(r.present).toEqual(end)
      }),
      { numRuns: 200 },
    )
  })
})
