import { describe, expect, it } from 'vitest'
import { applyCommand, type Command } from './index'
import { door, rectangle } from '../test-fixtures/build'
import type { Project } from '../model/schema'
import { validateProject } from '../model/validate'
import { deriveRooms } from '../rooms/rooms'

function ok(project: Project, cmd: Command): Project {
  const r = applyCommand(project, cmd)
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`)
  expect(validateProject(r.project).ok).toBe(true)
  return r.project
}

function fails(project: Project, cmd: Command): string {
  const r = applyCommand(project, cmd)
  if (r.ok) throw new Error('expected the command to fail')
  return r.error
}

function isDeepFrozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true
  if (!Object.isFrozen(value)) return false
  return Object.values(value).every(isDeepFrozen)
}

const floor = (p: Project) => p.floors[0]!
const wall = (p: Project, id: string) => floor(p).walls.find((w) => w.id === id)!
const corner = (p: Project, id: string) => floor(p).corners.find((c) => c.id === id)!

describe('applyCommand basics', () => {
  it('never changes the input and returns a deep-frozen project', () => {
    const before = rectangle(4000, 3000)
    const snapshot = structuredClone(before)
    const after = ok(before, { type: 'moveCorner', cornerId: 'c3', x: 4500, y: 3000 })
    expect(before).toEqual(snapshot)
    expect(isDeepFrozen(after)).toBe(true)
  })

  it('a frozen result cannot be mutated', () => {
    const after = ok(rectangle(4000, 3000), { type: 'renameProject', name: 'Flat 2' })
    expect(() => {
      ;(after as { name: string }).name = 'hacked'
    }).toThrow()
  })

  it('rejects a command that would make the model invalid', () => {
    expect(fails(rectangle(4000, 3000), { type: 'addWall', floorId: 'f1', wall: { id: 'w9', from: 'c1', to: 'c2' } })).toMatch(/wall-duplicate/)
  })

  it('rejects an unknown id with a clear message', () => {
    expect(fails(rectangle(4000, 3000), { type: 'deleteWall', wallId: 'nope' })).toMatch(/wall "nope" not found/)
  })
})

describe('corners and walls', () => {
  it('addCorner then addWall draws a new wall with a sketch length from geometry', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addCorner', floorId: 'f1', corner: { id: 'c9', x: 4000, y: 6000 } })
    p = ok(p, { type: 'addWall', floorId: 'f1', wall: { id: 'w9', from: 'c3', to: 'c9' } })
    expect(wall(p, 'w9').length).toMatchObject({ value: 3000, source: 'sketch', confirmed: false })
    expect(wall(p, 'w9').thickness.value).toBe(100)
  })

  it('moveCorner updates unconfirmed lengths of its walls and keeps confirmed ones', () => {
    let p = ok(rectangle(4000, 3000), { type: 'setLength', wallId: 'w1', value: 4000, source: 'typed' })
    p = ok(p, { type: 'moveCorner', cornerId: 'c3', x: 4000, y: 3500 })
    expect(wall(p, 'w2').length.value).toBe(3500)
    expect(wall(p, 'w1').length).toMatchObject({ value: 4000, confirmed: true })
    expect(corner(p, 'c3')).toMatchObject({ x: 4000, y: 3500 })
  })

  it('deleteCorner removes the walls attached to it', () => {
    const p = ok(rectangle(4000, 3000), { type: 'deleteCorner', cornerId: 'c1' })
    expect(floor(p).corners.map((c) => c.id)).toEqual(['c2', 'c3', 'c4'])
    expect(floor(p).walls.map((w) => w.id)).toEqual(['w2', 'w3'])
  })

  it('deleteWall keeps corners', () => {
    const p = ok(rectangle(4000, 3000), { type: 'deleteWall', wallId: 'w1' })
    expect(floor(p).walls).toHaveLength(3)
    expect(floor(p).corners).toHaveLength(4)
  })

  it('splitWall keeps the original id on the first half and moves openings to the half they sit in', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('o1', 'c1', 500) })
    p = ok(p, { type: 'addOpening', wallId: 'w1', opening: door('o2', 'c1', 3000, 700) })
    p = ok(p, { type: 'splitWall', wallId: 'w1', newCornerId: 'c9', newWallId: 'w9', at: { x: 2000, y: 0 } })
    expect(wall(p, 'w1')).toMatchObject({ from: 'c1', to: 'c9' })
    expect(wall(p, 'w9')).toMatchObject({ from: 'c9', to: 'c2' })
    expect(wall(p, 'w1').openings.map((o) => o.id)).toEqual(['o1'])
    const moved = wall(p, 'w9').openings[0]!
    expect(moved.id).toBe('o2')
    expect(moved.anchorCorner).toBe('c9')
    expect(moved.offset.value).toBe(1000)
  })

  it('splitWall rejects a point that is not on the wall', () => {
    expect(fails(rectangle(4000, 3000), { type: 'splitWall', wallId: 'w1', newCornerId: 'c9', newWallId: 'w9', at: { x: 2000, y: 500 } })).toMatch(/not on wall w1/)
  })

  it('splitWall rejects a split through an opening', () => {
    const p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('o1', 'c1', 1800) })
    expect(fails(p, { type: 'splitWall', wallId: 'w1', newCornerId: 'c9', newWallId: 'w9', at: { x: 2000, y: 0 } })).toMatch(/opening o1/)
  })
})

describe('dimensions and flags', () => {
  it('setLength stores a confirmed typed dim', () => {
    const p = ok(rectangle(4000, 3000), { type: 'setLength', wallId: 'w2', value: 3120, source: 'typed' })
    expect(wall(p, 'w2').length).toEqual({ value: 3120, source: 'typed', confidence: 1, toleranceMm: 5, confirmed: true })
  })

  it('setThickness and setCarriesFurniture', () => {
    let p = ok(rectangle(4000, 3000), { type: 'setThickness', wallId: 'w2', value: 250, source: 'typed' })
    p = ok(p, { type: 'setCarriesFurniture', wallId: 'w2', value: true })
    expect(wall(p, 'w2').thickness.value).toBe(250)
    expect(wall(p, 'w2').carriesFurniture).toBe(true)
  })
})

describe('openings', () => {
  it('add, update and delete an opening', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('o1', 'c1', 500) })
    p = ok(p, { type: 'updateOpening', openingId: 'o1', patch: { kind: 'window', sill: 900, head: 2100 } })
    expect(wall(p, 'w1').openings[0]).toMatchObject({ kind: 'window', sill: 900 })
    p = ok(p, { type: 'setOpeningOffset', openingId: 'o1', value: 1200, source: 'typed' })
    expect(wall(p, 'w1').openings[0]!.offset).toMatchObject({ value: 1200, confirmed: true })
    p = ok(p, { type: 'deleteOpening', openingId: 'o1' })
    expect(wall(p, 'w1').openings).toHaveLength(0)
  })

  it('rejects an opening that does not fit', () => {
    expect(fails(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('o1', 'c1', 3800) })).toMatch(/opening-fits/)
  })
})

describe('batch', () => {
  it('applies all commands or none', () => {
    const base = rectangle(4000, 3000)
    const good = ok(base, {
      type: 'batch',
      label: 'draw wall',
      commands: [
        { type: 'addCorner', floorId: 'f1', corner: { id: 'c9', x: 4000, y: 6000 } },
        { type: 'addWall', floorId: 'f1', wall: { id: 'w9', from: 'c3', to: 'c9' } },
      ],
    })
    expect(floor(good).walls).toHaveLength(5)
    expect(fails(base, {
      type: 'batch',
      label: 'bad',
      commands: [
        { type: 'addCorner', floorId: 'f1', corner: { id: 'c9', x: 4000, y: 6000 } },
        { type: 'deleteWall', wallId: 'nope' },
      ],
    })).toMatch(/nope/)
  })
})

describe('floors and heights', () => {
  it('addFloor, setWallHeight, setRoomHeight', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addFloor', floor: { id: 'f2', name: 'First floor', elevation: 2900 } })
    expect(p.floors[1]).toMatchObject({ id: 'f2', wallHeight: 2700, corners: [], walls: [] })
    p = ok(p, { type: 'setWallHeight', floorId: 'f2', value: 2600 })
    const roomId = deriveRooms(p.floors[0]!)[0]!.id
    p = ok(p, { type: 'setRoomHeight', floorId: 'f1', roomId, value: 3000 })
    expect(p.floors[1]!.wallHeight).toBe(2600)
    expect(p.floors[0]!.roomHeights).toEqual({ [roomId]: 3000 })
    p = ok(p, { type: 'setRoomHeight', floorId: 'f1', roomId, value: null })
    expect(p.floors[0]!.roomHeights).toEqual({})
  })
})

describe('measurements and snaps', () => {
  it('add, set and delete a diagonal measurement', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c1', b: 'c3', value: 5000, source: 'typed' } })
    expect(floor(p).measurements[0]).toMatchObject({ id: 'm1', a: 'c1', b: 'c3', value: { value: 5000, confirmed: true } })
    p = ok(p, { type: 'setMeasurement', measurementId: 'm1', value: 5010, source: 'laser' })
    expect(floor(p).measurements[0]!.value).toMatchObject({ value: 5010, source: 'laser' })
    p = ok(p, { type: 'deleteMeasurement', measurementId: 'm1' })
    expect(floor(p).measurements).toEqual([])
  })

  it('deleteCorner removes measurements on it and clears the anchor', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c1', b: 'c3', value: 5000, source: 'typed' } })
    p = ok(p, { type: 'setAnchor', floorId: 'f1', cornerId: 'c1' })
    p = ok(p, { type: 'deleteCorner', cornerId: 'c1' })
    expect(floor(p).measurements).toEqual([])
    expect(floor(p).anchorCornerIds).toEqual([])
  })

  it('snapOff sets the flag and clears the snap; snapOn clears the flag', () => {
    const base = rectangle(4000, 3000)
    const withSnap = { ...base, floors: [{ ...floor(base), corners: floor(base).corners.map((c, i) => (i === 0 ? { ...c, snap: { to: 90, drawn: 88 } } : c)) }] }
    let p = ok(withSnap, { type: 'snapOff', cornerId: 'c1' })
    expect(corner(p, 'c1').snapOff).toBe(true)
    expect(corner(p, 'c1').snap).toBeUndefined()
    p = ok(p, { type: 'snapOn', cornerId: 'c1' })
    expect(corner(p, 'c1').snapOff).toBeUndefined()
  })
})

describe('drawn angles', () => {
  it('moveCorner forgets the drawn angle and snap of the corner and its neighbours', () => {
    const base = rectangle(4000, 3000)
    const f = floor(base)
    const marked = { ...base, floors: [{ ...f, corners: f.corners.map((c) => ({ ...c, drawn: [{ a: 'w1', b: 'w4', deg: 90 }], snap: { to: 90, drawn: 89 } })) }] }
    const p = ok(marked, { type: 'moveCorner', cornerId: 'c2', x: 4100, y: 0 })
    for (const id of ['c1', 'c2', 'c3']) {
      expect(corner(p, id).drawn).toBeUndefined()
      expect(corner(p, id).snap).toBeUndefined()
    }
    expect(corner(p, 'c4').drawn).toEqual([{ a: 'w1', b: 'w4', deg: 90 }])
  })

  it('addWall from a corner with a typed angle succeeds and resets that angle', () => {
    const base = rectangle(4000, 3000)
    const f = floor(base)
    const typed = { ...base, floors: [{ ...f, corners: f.corners.map((c) => (c.id === 'c1' ? { ...c, angle: { value: 90, source: 'typed' as const, confidence: 1, toleranceMm: 5, confirmed: true } } : c)) }] }
    let p = ok(typed, { type: 'addCorner', floorId: 'f1', corner: { id: 'c9', x: 2000, y: 1500 } })
    p = ok(p, { type: 'addWall', floorId: 'f1', wall: { id: 'w9', from: 'c1', to: 'c9' } })
    expect(corner(p, 'c1').angle.confirmed).toBe(false)
  })
})

describe('clearLength', () => {
  it('puts a measured wall back to unmeasured, keeping its length and openings', () => {
    let p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 500) })
    p = ok(p, { type: 'setLength', wallId: 'w1', value: 4100, source: 'typed' })
    p = ok(p, { type: 'clearLength', wallId: 'w1' })
    expect(wall(p, 'w1').length).toMatchObject({ value: 4100, source: 'sketch', confirmed: false })
    expect(wall(p, 'w1').openings).toHaveLength(1)
  })

  it('refuses an unknown wall', () => {
    expect(fails(rectangle(4000, 3000), { type: 'clearLength', wallId: 'nope' })).toMatch(/nope/)
  })
})

describe('mergeWalls', () => {
  /** A 4000 x 3000 rectangle whose bottom wall is split at x = 1500 by corner c5. */
  function splitRect() {
    return ok(rectangle(4000, 3000), { type: 'splitWall', wallId: 'w1', newCornerId: 'c5', newWallId: 'w5', at: { x: 1500, y: 0 } })
  }

  it('joins the two walls at a straight corner; the wall ending there keeps its id', () => {
    const p = ok(splitRect(), { type: 'mergeWalls', cornerId: 'c5' })
    expect(floor(p).corners.map((c) => c.id)).not.toContain('c5')
    expect(floor(p).walls.map((w) => w.id)).not.toContain('w5')
    const w1 = floor(p).walls.find((w) => w.id === 'w1')!
    expect(w1).toMatchObject({ from: 'c1', to: 'c2' })
    expect(w1.length.value).toBeCloseTo(4000, 6)
  })

  it('keeps openings at the same place on the joined wall', () => {
    let p = splitRect()
    p = ok(p, { type: 'addOpening', wallId: 'w5', opening: door('d1', 'c2', 500) })
    p = ok(p, { type: 'mergeWalls', cornerId: 'c5' })
    const w1 = floor(p).walls.find((w) => w.id === 'w1')!
    expect(w1.openings).toHaveLength(1)
    const d = w1.openings[0]!
    // 500 mm from c2 on the right half is 500 mm from c2 on the whole wall
    expect(d.anchorCorner === 'c2' ? d.offset.value : 4000 - d.offset.value - d.width.value).toBeCloseTo(500, 6)
  })

  it('a confirmed length survives only when both halves were confirmed', () => {
    let p = splitRect()
    p = ok(p, { type: 'setLength', wallId: 'w1', value: 1500, source: 'typed' })
    const one = ok(p, { type: 'mergeWalls', cornerId: 'c5' })
    expect(floor(one).walls.find((w) => w.id === 'w1')!.length.confirmed).toBe(false)
    p = ok(p, { type: 'setLength', wallId: 'w5', value: 2500, source: 'typed' })
    const both = ok(p, { type: 'mergeWalls', cornerId: 'c5' })
    expect(floor(both).walls.find((w) => w.id === 'w1')!.length).toMatchObject({ value: 4000, confirmed: true })
  })

  it('a joined length is as uncertain as its two halves together', () => {
    let p = splitRect()
    p = ok(p, { type: 'setLength', wallId: 'w1', value: 1500, source: 'typed' })
    p = ok(p, { type: 'setLength', wallId: 'w5', value: 2500, source: 'typed' })
    const halves = wall(p, 'w1').length.toleranceMm + wall(p, 'w5').length.toleranceMm
    const joined = ok(p, { type: 'mergeWalls', cornerId: 'c5' })
    expect(wall(joined, 'w1').length.toleranceMm).toBeCloseTo(halves, 6)
  })

  it('refuses a corner that is not between exactly two walls', () => {
    const r = applyCommand(rectangle(4000, 3000), { type: 'mergeWalls', cornerId: 'c1' })
    expect(r.ok).toBe(false)
  })

  it('moves measurements and the anchor off the removed corner', () => {
    let p = splitRect()
    p = ok(p, { type: 'addMeasurement', floorId: 'f1', measurement: { id: 'm1', a: 'c5', b: 'c3', value: 3500, source: 'typed' } })
    p = ok(p, { type: 'mergeWalls', cornerId: 'c5' })
    expect(floor(p).measurements).toEqual([])
  })
})

describe('W1-5: openings stay attached when their wall moves or changes length', () => {
  /** w1 (c1 -> c2, 4000 mm) with a sketched door 1000 mm from c1 and a typed window 300 mm from c2. */
  function withOpenings() {
    let p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 1000) })
    p = ok(p, { type: 'addOpening', wallId: 'w1', opening: { ...door('win', 'c2', 300, 1200), kind: 'window', sill: 900, offset: { value: 300, source: 'typed', confidence: 1, toleranceMm: 5, confirmed: true } } })
    return p
  }
  const op = (p: Project, id: string) => wall(p, 'w1').openings.find((o) => o.id === id)!

  it('moving a corner stretches the wall: sketched offsets keep their proportion, typed stay pinned, widths never change', () => {
    const p = ok(withOpenings(), { type: 'moveCorner', cornerId: 'c2', x: 5000, y: 0 })
    expect(wall(p, 'w1').length.value).toBeCloseTo(5000, 6)
    expect(op(p, 'd1').offset.value).toBeCloseTo(1250, 6)
    expect(op(p, 'win').offset.value).toBe(300)
    expect(op(p, 'd1').width.value).toBe(800)
    expect(op(p, 'win').width.value).toBe(1200)
  })

  it('typing a shorter length keeps both on the wall', () => {
    const p = ok(withOpenings(), { type: 'setLength', wallId: 'w1', value: 3000, source: 'typed' })
    expect(op(p, 'd1').offset.value).toBeCloseTo(750, 6)
    expect(op(p, 'win').offset.value).toBe(300)
  })

  it('moving the whole wall sideways keeps openings on it, at the same offsets', () => {
    let p = withOpenings()
    p = ok(p, { type: 'batch', label: 'Move wall', commands: [{ type: 'moveCorner', cornerId: 'c1', x: 0, y: -500 }, { type: 'moveCorner', cornerId: 'c2', x: 4000, y: -500 }] })
    expect(op(p, 'd1').offset.value).toBeCloseTo(1000, 6)
    expect(op(p, 'win').offset.value).toBe(300)
  })
})

describe('overlapping openings (review)', () => {
  it('an opening that overlaps another on the same wall is refused; touching is fine', () => {
    const p = ok(rectangle(4000, 3000), { type: 'addOpening', wallId: 'w1', opening: door('d1', 'c1', 500) })
    expect(applyCommand(p, { type: 'addOpening', wallId: 'w1', opening: door('d2', 'c1', 1000) }).ok).toBe(false)
    expect(applyCommand(p, { type: 'addOpening', wallId: 'w1', opening: door('d3', 'c1', 1300) }).ok).toBe(true)
    // measured from the other corner: 4000 - 2900 - 800 = 300..1100 overlaps d1 (500..1300)
    expect(applyCommand(p, { type: 'addOpening', wallId: 'w1', opening: door('d4', 'c2', 2900) }).ok).toBe(false)
  })
})
