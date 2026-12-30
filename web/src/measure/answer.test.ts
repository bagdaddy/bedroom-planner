import { describe, expect, it } from 'vitest'
import { applyCommand, isVerified, measurePlan, solveFloor, type Floor, type Project } from '@designi/shared'
import { answerCommands, fixFor, previewAnswer } from './answer'

function rect(): Project {
  const d = (value: number) => ({ value, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false })
  const c = (id: string, x: number, y: number) => ({ id, x, y, angle: d(90) })
  const w = (id: string, from: string, to: string, len: number) => ({ id, from, to, length: d(len), thickness: d(100), carriesFurniture: false, openings: [] })
  const floor: Floor = {
    id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, roomHeights: {}, measurements: [], anchorCornerIds: [], recheck: [],
    corners: [c('c1', 0, 0), c('c2', 4000, 0), c('c3', 4000, 3000), c('c4', 0, 3000)],
    walls: [w('w1', 'c1', 'c2', 4000), w('w2', 'c2', 'c3', 3000), w('w3', 'c3', 'c4', 4000), w('w4', 'c4', 'c1', 3000)],
  }
  const s = solveFloor(floor)
  if (!s.ok) throw new Error('fixture')
  return { id: 'p', name: 'x', startedFrom: 'sketch', floors: [s.floor] }
}

const run = (p: Project, commands: ReturnType<typeof answerCommands>) => {
  const r = applyCommand(p, { type: 'batch', label: 'Measure', commands })
  if (!r.ok) throw new Error(r.error)
  return r.project
}

describe('measuring answers', () => {
  it('previewing a wall answer gives the solved floor without touching the project', () => {
    const p = rect()
    const r = previewAnswer(p, 'f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4200, 'm-1')
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    expect(r.floor.walls.find((w) => w.id === 'w3')!.length.value).toBeCloseTo(4200, 0)
    expect(p.floors[0]!.walls[0]!.length.value).toBe(4000)
  })

  it('a contradicting answer previews as a contradiction with a typo cause', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, 'm-1'))
    const r = previewAnswer(p, 'f1', { kind: 'wall', wallId: 'w3', suggested: 4000 }, 4100, 'm-1')
    expect(r.kind).toBe('contradiction')
    if (r.kind !== 'contradiction') return
    expect(r.contradiction.causes.some((c) => c.kind === 'typo' && c.id === 'w3')).toBe(true)
  })

  it('an impossible value is reported as invalid, not thrown', () => {
    expect(previewAnswer(rect(), 'f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, -5, 'm-1').kind).toBe('invalid')
  })

  it('a diagonal answer adds a measurement and solves', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'diagonal', a: 'c1', b: 'c3', suggested: 5000 }, 5000, 'm-1'))
    expect(p.floors[0]!.measurements).toHaveLength(1)
  })

  it('a diagonal previews and applies under the same measurement id', () => {
    const q = { kind: 'diagonal' as const, a: 'c1', b: 'c3', suggested: 5000 }
    const r = previewAnswer(rect(), 'f1', q, 5000, 'm-7')
    expect(r.kind).toBe('ok')
    const p = run(rect(), answerCommands('f1', q, 5000, 'm-7'))
    expect(p.floors[0]!.measurements.map((m) => m.id)).toEqual(['m-7'])
  })

  it('a typo on another wall keeps the new value and puts that wall back to be measured, never inventing a value', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, 'm-1'))
    const q = { kind: 'wall' as const, wallId: 'w3', suggested: 4000 }
    const r = previewAnswer(p, 'f1', q, 4100, 'm-1')
    if (r.kind !== 'contradiction') throw new Error('expected contradiction')
    const typoOnW1 = r.contradiction.causes.find((c) => c.kind === 'typo' && c.id === 'w1')!
    const fix = fixFor(p.floors[0]!, q, 4100, 'm-1', typoOnW1)
    if (fix.kind !== 'apply') throw new Error('expected commands')
    const fixed = run(p, fix.commands)
    const w1 = fixed.floors[0]!.walls.find((w) => w.id === 'w1')!
    expect(w1.length.confirmed).toBe(false)
    expect(w1.length.value).toBeCloseTo(4100, -1)
    expect(fixed.floors[0]!.walls.find((w) => w.id === 'w3')!.length).toMatchObject({ value: 4100, confirmed: true })
  })

  it('"measure it again" marks the wall doubted: asked first, and the plan stays unverified until it is measured', () => {
    let p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, 'm-1'))
    p = run(p, answerCommands('f1', { kind: 'wall', wallId: 'w2', suggested: 3000 }, 3000, 'm-1'))
    const q = { kind: 'wall' as const, wallId: 'w3', suggested: 4000 }
    const r = previewAnswer(p, 'f1', q, 4400, 'm-1')
    if (r.kind !== 'contradiction') throw new Error('expected contradiction')
    const fix = fixFor(p.floors[0]!, q, 4400, 'm-1', r.contradiction.causes.find((c) => c.kind === 'typo' && c.id === 'w1')!)
    if (fix.kind !== 'apply') throw new Error('expected commands')
    const f = run(p, fix.commands).floors[0]!
    // the solver can infer w1 from w3 and the square corners, but the user doubted it
    expect(isVerified(f)).toBe(false)
    expect(measurePlan(f).questions[0]).toMatchObject({ kind: 'wall', wallId: 'w1' })
  })

  it('a doubted earlier diagonal is removed and asked again', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'diagonal', a: 'c1', b: 'c3', suggested: 5000 }, 5000, 'm-old'))
    const fix = fixFor(p.floors[0]!, { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, 'm-new', { kind: 'typo', target: 'measurement', id: 'm-old', impliedValue: 5100 })
    if (fix.kind !== 'apply') throw new Error('expected commands')
    const f = run(p, fix.commands).floors[0]!
    expect(f.measurements).toEqual([])
    expect(measurePlan(f).questions[0]).toMatchObject({ kind: 'diagonal', a: 'c1', b: 'c3' })
  })

  /** w1 = 4000 and w2 = 3000 typed, then the diagonal c1~c3 answered 5400 (should be 5000). */
  function diagonalConflict() {
    let p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, 'x'))
    p = run(p, answerCommands('f1', { kind: 'wall', wallId: 'w2', suggested: 3000 }, 3000, 'x'))
    const q = { kind: 'diagonal' as const, a: 'c1', b: 'c3', suggested: 5000 }
    const r = previewAnswer(p, 'f1', q, 5400, 'm-9')
    if (r.kind !== 'contradiction') throw new Error('expected contradiction')
    return { p, q, causes: r.contradiction.causes }
  }

  it('a typo in the diagonal just typed asks to re-enter it (the first cause used to fail)', () => {
    const { p, q, causes } = diagonalConflict()
    const self = causes.find((c) => c.kind === 'typo' && c.id === 'm-9')
    expect(self).toBeDefined()
    expect(fixFor(p.floors[0]!, q, 5400, 'm-9', self!)).toEqual({ kind: 'reenter', suggested: 5000 })
  })

  it('every cause of a diagonal conflict gives commands that apply, or asks to re-enter', () => {
    const { p, q, causes } = diagonalConflict()
    expect(causes.length).toBeGreaterThan(1)
    for (const cause of causes) {
      const fix = fixFor(p.floors[0]!, q, 5400, 'm-9', cause)
      if (fix.kind === 'reenter') continue
      const r = applyCommand(p, { type: 'batch', label: 'Measure', commands: fix.commands })
      expect(r.ok, JSON.stringify(cause)).toBe(true)
    }
  })

  it('a not-square cause stops snapping those corners and leaves the floor solved, keeping the diagonal', () => {
    const { p, q, causes } = diagonalConflict()
    const notSquare = causes.find((c) => c.kind === 'not-square')!
    const fix = fixFor(p.floors[0]!, q, 5400, 'm-9', notSquare)
    if (fix.kind !== 'apply') throw new Error('expected commands')
    expect(fix.commands.at(-1)).toEqual({ type: 'solveFloor', floorId: 'f1' })
    const fixed = run(p, fix.commands)
    expect(fixed.floors[0]!.measurements.map((m) => m.id)).toEqual(['m-9'])
  })
})
