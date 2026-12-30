import { describe, expect, it } from 'vitest'
import { applyCommand, solveFloor, type Floor, type Project } from '@designi/shared'
import { answerCommands, fixCommands, previewAnswer } from './answer'

function rect(): Project {
  const d = (value: number) => ({ value, source: 'sketch' as const, confidence: 0, toleranceMm: 1000, confirmed: false })
  const c = (id: string, x: number, y: number) => ({ id, x, y, angle: d(90) })
  const w = (id: string, from: string, to: string, len: number) => ({ id, from, to, length: d(len), thickness: d(100), carriesFurniture: false, openings: [] })
  const floor: Floor = {
    id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, roomHeights: {}, measurements: [], anchorCornerIds: [],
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
const ids = () => {
  let n = 0
  return (k: string) => `${k}${++n}`
}

describe('measuring answers', () => {
  it('previewing a wall answer gives the solved floor without touching the project', () => {
    const p = rect()
    const r = previewAnswer(p, 'f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4200)
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    expect(r.floor.walls.find((w) => w.id === 'w3')!.length.value).toBeCloseTo(4200, 0)
    expect(p.floors[0]!.walls[0]!.length.value).toBe(4000)
  })

  it('a contradicting answer previews as a contradiction with a typo cause', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, ids()))
    const r = previewAnswer(p, 'f1', { kind: 'wall', wallId: 'w3', suggested: 4000 }, 4100)
    expect(r.kind).toBe('contradiction')
    if (r.kind !== 'contradiction') return
    expect(r.contradiction.causes.some((c) => c.kind === 'typo' && c.id === 'w3')).toBe(true)
  })

  it('an impossible value is reported as invalid, not thrown', () => {
    expect(previewAnswer(rect(), 'f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, -5).kind).toBe('invalid')
  })

  it('a diagonal answer adds a measurement and solves', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'diagonal', a: 'c1', b: 'c3', suggested: 5000 }, 5000, ids()))
    expect(p.floors[0]!.measurements).toHaveLength(1)
  })

  it('fixing a typo keeps the new value and corrects the other wall', () => {
    const p = run(rect(), answerCommands('f1', { kind: 'wall', wallId: 'w1', suggested: 4000 }, 4000, ids()))
    const q = { kind: 'wall' as const, wallId: 'w3', suggested: 4000 }
    const r = previewAnswer(p, 'f1', q, 4100)
    if (r.kind !== 'contradiction') throw new Error('expected contradiction')
    const typoOnW1 = r.contradiction.causes.find((c) => c.kind === 'typo' && c.id === 'w1')!
    const fixed = run(p, fixCommands('f1', q, 4100, typoOnW1, ids())!)
    expect(fixed.floors[0]!.walls.find((w) => w.id === 'w1')!.length.value).toBeCloseTo(4100, -1)
    expect(fixed.floors[0]!.walls.find((w) => w.id === 'w3')!.length.value).toBe(4100)
  })
})
