// The door and window tools: a tap on a wall places an opening centred where you tapped.
import { dim, type Command, type Floor, type Opening } from '@designi/shared'
import { hitTest } from './hit'
import type { MakeId } from './wallTool'

export type OpeningKind = Extract<Opening['kind'], 'door' | 'window'>

/** Common Lithuanian sizes, mm. Changed per opening in the side panel. */
export const OPENING_DEFAULTS: Readonly<Record<OpeningKind, { width: number; sill: number; head: number }>> = {
  door: { width: 800, sill: 0, head: 2100 },
  window: { width: 1200, sill: 900, head: 2100 },
}

export function planOpeningTap(floor: Floor, point: { x: number; y: number }, radiusMm: number, kind: OpeningKind, makeId: MakeId): Command | null {
  const target = hitTest(floor, point, radiusMm)
  if (target.kind !== 'wall') return null
  const wall = floor.walls.find((w) => w.id === target.id)!
  const length = wall.length.value
  const { width, sill, head } = OPENING_DEFAULTS[kind]
  if (width > length) return null
  const centre = target.t * length
  const fromStart = Math.max(0, Math.min(centre - width / 2, length - width))
  const nearStart = centre <= length / 2
  const offset = nearStart ? fromStart : length - fromStart - width
  return {
    type: 'addOpening',
    wallId: wall.id,
    opening: {
      id: makeId('o'),
      kind,
      anchorCorner: nearStart ? wall.from : wall.to,
      offset: dim(offset, 'sketch'),
      width: dim(width, 'sketch'),
      sill,
      head,
    },
  }
}
