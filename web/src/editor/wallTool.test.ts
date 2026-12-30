import { describe, expect, it } from 'vitest'
import { applyCommand, deriveRooms, type Command, type Floor, type Project } from '@designi/shared'
import { planWallClick } from './wallTool'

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

/** Clicks a chain of points with the wall tool, dispatching each click as one batch. */
function draw(project: Project, points: [number, number][], makeId = counterIds()): Project {
  let p = project
  let prev: string | null = null
  for (const [x, y] of points) {
    const click = planWallClick(p.floors[0]!, { x, y }, 150, prev, makeId)
    if (click.commands.length) {
      const r = applyCommand(p, { type: 'batch', label: 'Draw wall', commands: click.commands } as Command)
      if (!r.ok) throw new Error(r.error)
      p = r.project
    }
    prev = click.ends ? null : click.cornerId
  }
  return p
}

const floor = (p: Project): Floor => p.floors[0]!

describe('wall tool', () => {
  it('four clicks and a click on the start close a room', () => {
    const p = draw(emptyProject(), [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [40, 30]])
    expect(floor(p).walls).toHaveLength(4)
    expect(floor(p).corners).toHaveLength(4)
    expect(deriveRooms(floor(p))).toHaveLength(1)
  })

  it('a wall drawn from wall to wall splits both and makes two rooms', () => {
    const ids = counterIds()
    let p = draw(emptyProject(), [[0, 0], [6000, 0], [6000, 3000], [0, 3000], [0, 0]], ids)
    p = draw(p, [[2000, 0], [2000, 3000]], ids)
    expect(deriveRooms(floor(p))).toHaveLength(2)
    expect(floor(p).walls).toHaveLength(7)
  })

  it('three rooms', () => {
    const ids = counterIds()
    let p = draw(emptyProject(), [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]], ids)
    p = draw(p, [[3000, 0], [3000, 4000]], ids)
    p = draw(p, [[3000, 2000], [6000, 2000]], ids)
    expect(deriveRooms(floor(p))).toHaveLength(3)
  })

  it('clicking the same corner twice adds nothing', () => {
    const p0 = draw(emptyProject(), [[0, 0]])
    const click = planWallClick(floor(p0), { x: 10, y: 10 }, 150, floor(p0).corners[0]!.id, counterIds())
    expect(click.commands).toEqual([])
  })
})
