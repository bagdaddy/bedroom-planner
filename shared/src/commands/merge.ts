// mergeWalls: the inverse of splitWall. Joins the two walls at a straight corner into one.
import type { Dim, Floor, Opening, Project, Wall } from '../model/schema'
import { dim, SOURCE_RANK } from '../model/dim'
import { derivedDim } from '../model/openings'
import { CommandError, cornerById } from './lookup'
import { forgetDrawnAngle } from './drawn'

/** Only corners this close to straight may be merged (degrees from 180). */
export const MERGE_WITHIN_DEG = 3

const other = (w: Wall, c: string) => (w.from === c ? w.to : w.from)

/** Distance of an opening's near edge from corner `start` along wall w. */
function fromCorner(w: Wall, o: Opening, start: string): number {
  return o.anchorCorner === start ? o.offset.value : w.length.value - o.offset.value - o.width.value
}

/** Two-wall corners whose walls are within MERGE_WITHIN_DEG of a straight line. */
export function straightCorners(floor: Floor): string[] {
  return floor.corners.filter((c) => straightness(floor, c.id) !== null).map((c) => c.id)
}

function straightness(floor: Floor, cornerId: string): [Wall, Wall] | null {
  const walls = floor.walls.filter((w) => w.from === cornerId || w.to === cornerId)
  if (walls.length !== 2) return null
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const c = pos.get(cornerId)!
  const a = pos.get(other(walls[0]!, cornerId))!
  const b = pos.get(other(walls[1]!, cornerId))!
  const ha = Math.atan2(a.y - c.y, a.x - c.x)
  const hb = Math.atan2(b.y - c.y, b.x - c.x)
  let d = Math.abs(ha - hb) * (180 / Math.PI)
  if (d > 180) d = 360 - d
  return Math.abs(d - 180) <= MERGE_WITHIN_DEG ? [walls[0]!, walls[1]!] : null
}

function joinedLength(a: Dim, b: Dim): Dim {
  const source = SOURCE_RANK[a.source] <= SOURCE_RANK[b.source] ? a.source : b.source
  const joined = dim(a.value + b.value, source)
  // two measured halves add up their tolerances; the source's default would claim more certainty
  return joined.confirmed ? { ...joined, toleranceMm: a.toleranceMm + b.toleranceMm } : joined
}

/** Mutates a draft project (called inside applyCommand's produce). */
export function mergeWalls(p: Project, cornerId: string): void {
  const { floor } = cornerById(p, cornerId)
  const pair = straightness(floor, cornerId)
  if (!pair) throw new CommandError(`corner ${cornerId} is not a straight joint between two walls`)
  // the wall that ends at the corner keeps its id (splitWall kept the id on the first half)
  const [keep, gone] = pair[0].to === cornerId || pair[1].to !== cornerId ? pair : [pair[1], pair[0]]
  const a = other(keep, cornerId)
  const b = other(gone, cornerId)
  const keepLen = keep.length.value
  const total = keepLen + gone.length.value
  const place = (o: Opening, s: number): Opening => {
    if (o.anchorCorner === b) return { ...o, offset: { ...o.offset, value: total - s - o.width.value } }
    if (o.anchorCorner === a) return { ...o, offset: { ...o.offset, value: s } }
    return { ...o, anchorCorner: a, offset: derivedDim(o.offset, s) }
  }
  const openings = [
    ...keep.openings.map((o) => place(o, fromCorner(keep, o, a))),
    ...gone.openings.map((o) => place(o, keepLen + fromCorner(gone, o, cornerId))),
  ]
  const merged: Wall = {
    ...keep,
    from: a,
    to: b,
    length: joinedLength(keep.length, gone.length),
    carriesFurniture: keep.carriesFurniture || gone.carriesFurniture,
    openings,
  }
  delete merged.drawnLength
  floor.walls = floor.walls.filter((w) => w.id !== gone.id).map((w) => (w.id === keep.id ? merged : w))
  floor.corners = floor.corners.filter((c) => c.id !== cornerId)
  floor.measurements = floor.measurements.filter((m) => m.a !== cornerId && m.b !== cornerId)
  floor.anchorCornerIds = floor.anchorCornerIds.filter((x) => x !== cornerId)
  forgetDrawnAngle(floor, new Set([a, b]))
}
