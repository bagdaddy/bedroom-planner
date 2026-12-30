// The wall tool: each click adds a corner (or reuses one, or splits a wall) and joins it to the previous one.
import type { Command, Floor } from '@designi/shared'
import { hitTest, type Target } from './hit'
import type { IdKind } from './ids'

export type MakeId = (kind: IdKind) => string

export type WallClick = {
  /** Commands to dispatch as one batch; empty when nothing changes. */
  readonly commands: Command[]
  /** The corner the chain now ends at. */
  readonly cornerId: string
  /** True when a later click lands on existing geometry (a corner or a wall): the chain ends there. */
  readonly ends: boolean
}

/** A corner for the target, made if needed. */
function cornerFor(floor: Floor, target: Target, makeId: MakeId): { cornerId: string; commands: Command[] } {
  switch (target.kind) {
    case 'corner':
      return { cornerId: target.id, commands: [] }
    case 'wall': {
      const cornerId = makeId('c')
      return {
        cornerId,
        commands: [{ type: 'splitWall', wallId: target.id, newCornerId: cornerId, newWallId: makeId('w'), at: target.at }],
      }
    }
    case 'free': {
      const cornerId = makeId('c')
      return { cornerId, commands: [{ type: 'addCorner', floorId: floor.id, corner: { id: cornerId, ...target.at } }] }
    }
  }
}

function wallExists(floor: Floor, a: string, b: string): boolean {
  return floor.walls.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))
}

export function planWallClick(
  floor: Floor,
  point: { x: number; y: number },
  radiusMm: number,
  previousCornerId: string | null,
  makeId: MakeId,
): WallClick {
  const target = hitTest(floor, point, radiusMm)
  const { cornerId, commands } = cornerFor(floor, target, makeId)
  const all = [...commands]
  if (previousCornerId && previousCornerId !== cornerId && !wallExists(floor, previousCornerId, cornerId)) {
    all.push({ type: 'addWall', floorId: floor.id, wall: { id: makeId('w'), from: previousCornerId, to: cornerId } })
  }
  return { commands: all, cornerId, ends: previousCornerId !== null && target.kind !== 'free' }
}
