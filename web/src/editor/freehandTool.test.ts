// W1-4: "A roughly drawn rectangle becomes four walls and one room."
import { describe, expect, it } from 'vitest'
import { applyCommand, deriveRooms, type Command, type Project } from '@designi/shared'
import { planFreehand } from './freehandTool'

type P = { x: number; y: number }

function emptyProject(): Project {
  return {
    id: 'p',
    name: 'x',
    startedFrom: 'sketch',
    floors: [{ id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, corners: [], walls: [], roomHeights: {}, measurements: [], anchorCornerIds: [], recheck: [] }],
  }
}

function counterIds() {
  let n = 0
  return (k: string) => `${k}${++n}`
}

/** A hand-drawn path through the vertices: a point every 40 mm with up to ±60 mm wobble. */
function hand(vertices: P[]): P[] {
  const out: P[] = []
  let k = 0
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i]!
    const b = vertices[i + 1]!
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 40))
    for (let j = 0; j < n; j++) {
      const t = j / n
      const w = Math.sin(k++ * 2.3) * 60
      out.push({ x: a.x + (b.x - a.x) * t + w * 0.3, y: a.y + (b.y - a.y) * t - w * 0.4 })
    }
  }
  return [...out, vertices[vertices.length - 1]!]
}

function stroke(p: Project, points: P[], makeId = counterIds()): Project {
  const r0 = planFreehand(p, 'f1', points, 150, makeId)
  if (!r0.ok) throw new Error(r0.error)
  const commands = r0.commands
  if (commands.length === 0) return p
  const r = applyCommand(p, { type: 'batch', label: 'Draw freehand', commands } as Command)
  if (!r.ok) throw new Error(r.error)
  return r.project
}

const angleOf = (p: Project, id: string) => p.floors[0]!.corners.find((c) => c.id === id)!.angle.value

describe('planFreehand', () => {
  it('a roughly drawn rectangle becomes four walls and one room, squared up', () => {
    // drawn slightly crooked (corners up to ~2° off square), ending near the start
    const p = stroke(emptyProject(), hand([{ x: 0, y: 0 }, { x: 4050, y: 60 }, { x: 3980, y: 3020 }, { x: 40, y: 2950 }, { x: 120, y: 90 }]))
    const f = p.floors[0]!
    expect(f.walls).toHaveLength(4)
    expect(f.corners).toHaveLength(4)
    expect(deriveRooms(f)).toHaveLength(1)
    for (const c of f.corners) expect(Math.abs(angleOf(p, c.id) - 90)).toBeLessThan(0.1)
  })

  it('a stroke that starts mid-wall still gives four walls (the start is not a corner)', () => {
    const p = stroke(emptyProject(), hand([{ x: 2000, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }, { x: 1900, y: 30 }]))
    expect(p.floors[0]!.walls).toHaveLength(4)
    expect(deriveRooms(p.floors[0]!)).toHaveLength(1)
  })

  it('an open stroke ending on an existing room joins it and makes a second room', () => {
    const ids = counterIds()
    let p = stroke(emptyProject(), hand([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }]), ids)
    // from the top-right corner, out to the right, down, and back to the bottom-right corner
    p = stroke(p, hand([{ x: 4000, y: 0 }, { x: 7000, y: 0 }, { x: 7000, y: 3000 }, { x: 4030, y: 3010 }]), ids)
    expect(deriveRooms(p.floors[0]!)).toHaveLength(2)
    expect(p.floors[0]!.walls).toHaveLength(7)
  })

  it('a scribble or a tap adds nothing', () => {
    expect(planFreehand(emptyProject(), 'f1', [{ x: 0, y: 0 }, { x: 20, y: 10 }], 150, counterIds())).toEqual({ ok: true, commands: [] })
  })

  const room = (ids = counterIds()) => stroke(emptyProject(), hand([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }]), ids)

  it('a stroke ending on a door says why it was not drawn (it used to vanish silently)', () => {
    const ids = counterIds()
    let p = room(ids)
    const top = p.floors[0]!.walls.find((w) => {
      const c = p.floors[0]!.corners
      const a = c.find((x) => x.id === w.from)!
      const b = c.find((x) => x.id === w.to)!
      return Math.abs(a.y) < 1 && Math.abs(b.y) < 1
    })!
    const r = applyCommand(p, { type: 'addOpening', wallId: top.id, opening: { id: 'd1', kind: 'door', anchorCorner: top.from, offset: { value: 1600, source: 'sketch', confidence: 0, toleranceMm: 400, confirmed: false }, width: { value: 800, source: 'sketch', confidence: 0, toleranceMm: 200, confirmed: false }, sill: 0, head: 2100 } })
    if (!r.ok) throw new Error(r.error)
    p = r.project
    const plan = planFreehand(p, 'f1', hand([{ x: 2000, y: 1500 }, { x: 2000, y: 0 }]), 150, ids)
    expect(plan.ok).toBe(false)
    if (plan.ok) return
    expect(plan.error).toMatch(/door or window/)
    expect(plan.error).not.toMatch(/w\d|d1/)
  })

  it('a stroke that crosses itself is refused with a message, not turned into crossing walls', () => {
    const bowTie = hand([{ x: 0, y: 0 }, { x: 4000, y: 3000 }, { x: 4000, y: 0 }, { x: 0, y: 3000 }, { x: 0, y: 0 }])
    const plan = planFreehand(emptyProject(), 'f1', bowTie, 150, counterIds())
    expect(plan).toEqual({ ok: false, error: expect.stringMatching(/crosses itself/) })
  })

  it('a stroke straight across an existing wall is refused with a message', () => {
    const ids = counterIds()
    const p = room(ids)
    const plan = planFreehand(p, 'f1', hand([{ x: 2000, y: 1500 }, { x: 2000, y: -1500 }]), 150, ids)
    expect(plan).toEqual({ ok: false, error: expect.stringMatching(/crosses a wall/) })
  })
})
