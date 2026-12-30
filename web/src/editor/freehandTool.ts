// The freehand tool: one stroke becomes straight walls. Each simplified vertex goes through the
// wall tool (so it snaps to corners and splits walls the same way), then straight joints are
// merged and the floor is straightened.
import { applyCommand, simplifyStroke, straightCorners, type Command, type Project } from '@designi/shared'
import { planWallClick, type MakeId } from './wallTool'

type P = { x: number; y: number }

function step(project: Project, commands: Command[]): Project {
  if (commands.length === 0) return project
  const r = applyCommand(project, { type: 'batch', label: 'Draw freehand', commands })
  if (!r.ok) throw new Error(r.error)
  return r.project
}

/** Commands for one stroke in world mm, or [] when it is too small to be walls. */
export function planFreehand(project: Project, floorId: string, points: readonly P[], radiusMm: number, makeId: MakeId): Command[] {
  const stroke = simplifyStroke(points)
  if (stroke.points.length < 2) return []
  const floorOf = (p: Project) => p.floors.find((f) => f.id === floorId)!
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
  } catch {
    return []
  }
  const solve: Command = { type: 'solveFloor', floorId }
  return applyCommand(draft, solve).ok ? [...all, solve] : all
}
