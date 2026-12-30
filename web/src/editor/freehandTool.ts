// The freehand tool: one stroke becomes straight walls. Each simplified vertex goes through the
// wall tool (so it snaps to corners and splits walls the same way), then straight joints are
// merged and the floor is straightened. A stroke that cannot become walls says why.
import { applyCommand, crossingWalls, segmentsCross, simplifyStroke, straightCorners, type Command, type Floor, type Project } from '@designi/shared'
import { planWallClick, type MakeId } from './wallTool'

type P = { x: number; y: number }

export type FreehandPlan = { ok: true; commands: Command[] } | { ok: false; error: string }

export const FREEHAND_ERRORS = {
  selfCrossing: 'The stroke crosses itself. Draw the outline once around, without crossing.',
  crossesWall: 'The stroke crosses a wall. Start and end strokes on walls instead of drawing through them.',
  opening: "A stroke can't start or end on a door or window. Start or end it on the wall beside the opening.",
  other: "Couldn't turn that stroke into walls. Try drawing it again.",
} as const

class StrokeError extends Error {}

function step(project: Project, commands: Command[]): Project {
  if (commands.length === 0) return project
  const r = applyCommand(project, { type: 'batch', label: 'Draw freehand', commands })
  if (!r.ok) throw new StrokeError(/through opening/.test(r.error) ? FREEHAND_ERRORS.opening : FREEHAND_ERRORS.other)
  return r.project
}

/** Whether the simplified stroke crosses itself (closing segment included when it closes). */
function crossesItself(points: readonly P[], closed: boolean): boolean {
  const segs = points.slice(1).map((b, i) => [points[i]!, b] as const)
  if (closed && points.length > 2) segs.push([points[points.length - 1]!, points[0]!])
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 2; j < segs.length; j++) {
      if (closed && i === 0 && j === segs.length - 1) continue
      if (segmentsCross(segs[i]![0], segs[i]![1], segs[j]![0], segs[j]![1])) return true
    }
  }
  return false
}

const pairKeys = (f: Floor) => new Set(crossingWalls(f).map(([a, b]) => [a, b].sort().join('|')))

/** Commands for one stroke in world mm; no commands when it is too small to be walls. */
export function planFreehand(project: Project, floorId: string, points: readonly P[], radiusMm: number, makeId: MakeId): FreehandPlan {
  const stroke = simplifyStroke(points)
  if (stroke.points.length < 2) return { ok: true, commands: [] }
  if (crossesItself(stroke.points, stroke.closed)) return { ok: false, error: FREEHAND_ERRORS.selfCrossing }
  const floorOf = (p: Project) => p.floors.find((f) => f.id === floorId)!
  const crossingBefore = pairKeys(floorOf(project))
  const all: Command[] = []
  let draft = project
  let prev: string | null = null
  let first: string | null = null
  const visit = (pt: P) => {
    const click = planWallClick(floorOf(draft), pt, radiusMm, prev, makeId)
    draft = step(draft, click.commands)
    all.push(...click.commands)
    first ??= click.cornerId
    prev = click.cornerId
  }
  try {
    stroke.points.forEach(visit)
    if (stroke.closed && first) {
      const start = floorOf(draft).corners.find((c) => c.id === first)!
      visit({ x: start.x, y: start.y })
    }
    // a freshly made corner that sits on a straight line is a wobble, not a corner
    const fresh = new Set(all.flatMap((c) => (c.type === 'addCorner' ? [c.corner.id] : [])))
    for (const id of straightCorners(floorOf(draft)).filter((c) => fresh.has(c))) {
      const merge: Command = { type: 'mergeWalls', cornerId: id }
      draft = step(draft, [merge])
      all.push(merge)
    }
  } catch (e) {
    if (e instanceof StrokeError) return { ok: false, error: e.message }
    throw e
  }
  if ([...pairKeys(floorOf(draft))].some((k) => !crossingBefore.has(k))) return { ok: false, error: FREEHAND_ERRORS.crossesWall }
  const solve: Command = { type: 'solveFloor', floorId }
  return { ok: true, commands: applyCommand(draft, solve).ok ? [...all, solve] : all }
}
