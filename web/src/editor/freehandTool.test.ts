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
    floors: [{ id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, corners: [], walls: [], roomHeights: {}, measurements: [], anchorCornerIds: [] }],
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
  const commands = planFreehand(p, 'f1', points, 150, makeId)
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
    expect(planFreehand(emptyProject(), 'f1', [{ x: 0, y: 0 }, { x: 20, y: 10 }], 150, counterIds())).toEqual([])
  })
})
