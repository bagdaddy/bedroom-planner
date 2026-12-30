// Validation: shape via Zod, then the cross-reference rules Zod cannot express.
import { ProjectSchema, type Dim, type Floor, type Project, type Wall } from './schema'

export type ValidationRule =
  | 'shape'
  | 'unique-id'
  | 'wall-corner-exists'
  | 'wall-distinct-corners'
  | 'wall-duplicate'
  | 'wall-length-positive'
  | 'wall-thickness-positive'
  | 'angle-range'
  | 'confirmed-needs-measurement'
  | 'snap-target'
  | 'opening-anchor'
  | 'opening-fits'
  | 'opening-width-positive'
  | 'opening-sill-below-head'
  | 'opening-within-height'
  | 'floor-height-positive'

export type ValidationIssue = { rule: ValidationRule; path: string; message: string }

export type ValidationResult = { ok: true; project: Project } | { ok: false; issues: ValidationIssue[] }

export class ModelValidationError extends Error {
  readonly issues: readonly ValidationIssue[]
  constructor(issues: readonly ValidationIssue[]) {
    super(`Invalid project:\n${issues.map((i) => `- [${i.rule}] ${i.path}: ${i.message}`).join('\n')}`)
    this.name = 'ModelValidationError'
    this.issues = issues
  }
}

/** Snap targets the solver may use (brief section 6). */
export const SNAP_TARGETS: readonly number[] = [45, 90, 135, 180, 225, 270, 315]

/** Lengths are compared with a little slack for floating point. */
const EPS_MM = 1e-6

export function validateProject(input: unknown): ValidationResult {
  const parsed = ProjectSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ rule: 'shape', path: i.path.join('.'), message: i.message })),
    }
  }
  const issues = [...checkIds(parsed.data), ...parsed.data.floors.flatMap((f, i) => checkFloor(f, `floors.${i}`))]
  return issues.length === 0 ? { ok: true, project: parsed.data } : { ok: false, issues }
}

/** Parse or throw. Use at boundaries: loading files, storage, API bodies. */
export function parseProject(input: unknown): Project {
  const result = validateProject(input)
  if (!result.ok) throw new ModelValidationError(result.issues)
  return result.project
}

function checkIds(project: Project): ValidationIssue[] {
  const seen = new Map<string, string>()
  const issues: ValidationIssue[] = []
  const visit = (id: string, path: string) => {
    const first = seen.get(id)
    if (first !== undefined) {
      issues.push({ rule: 'unique-id', path, message: `id "${id}" is already used at ${first}` })
    } else {
      seen.set(id, path)
    }
  }
  project.floors.forEach((floor, fi) => {
    visit(floor.id, `floors.${fi}`)
    floor.corners.forEach((c, ci) => visit(c.id, `floors.${fi}.corners.${ci}`))
    floor.walls.forEach((w, wi) => {
      visit(w.id, `floors.${fi}.walls.${wi}`)
      w.openings.forEach((o, oi) => visit(o.id, `floors.${fi}.walls.${wi}.openings.${oi}`))
    })
  })
  return issues
}

function checkFloor(floor: Floor, path: string): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  if (floor.wallHeight <= 0) {
    issues.push({ rule: 'floor-height-positive', path: `${path}.wallHeight`, message: `wall height must be above 0, got ${floor.wallHeight}` })
  }
  for (const [room, h] of Object.entries(floor.roomHeights)) {
    if (h <= 0) {
      issues.push({ rule: 'floor-height-positive', path: `${path}.roomHeights.${room}`, message: `room height must be above 0, got ${h}` })
    }
  }
  floor.corners.forEach((c, ci) => issues.push(...checkCorner(c.angle, c.snap, `${path}.corners.${ci}`)))

  const cornerIds = new Set(floor.corners.map((c) => c.id))
  // A room override can raise a wall above the floor default, so openings are checked against the tallest.
  const tallest = Math.max(floor.wallHeight, ...Object.values(floor.roomHeights))
  const pairs = new Map<string, string>()
  floor.walls.forEach((wall, wi) => {
    const wp = `${path}.walls.${wi}`
    issues.push(...checkWall(wall, wp, cornerIds, tallest))
    const key = [wall.from, wall.to].sort().join('|')
    const other = pairs.get(key)
    if (other !== undefined && wall.from !== wall.to) {
      issues.push({ rule: 'wall-duplicate', path: wp, message: `wall ${wall.id} joins the same corners as wall ${other}` })
    } else {
      pairs.set(key, wall.id)
    }
  })
  return issues
}

function checkCorner(angle: Dim, snap: { to: number; drawn: number } | undefined, path: string): ValidationIssue[] {
  const issues = checkConfirmed(angle, `${path}.angle`)
  if (angle.value <= 0 || angle.value >= 360) {
    issues.push({ rule: 'angle-range', path: `${path}.angle`, message: `angle must be between 0 and 360 degrees, got ${angle.value}` })
  }
  if (snap && !SNAP_TARGETS.includes(snap.to)) {
    issues.push({ rule: 'snap-target', path: `${path}.snap`, message: `snap target must be a multiple of 45 degrees, got ${snap.to}` })
  }
  return issues
}

function checkConfirmed(d: Dim, path: string): ValidationIssue[] {
  if (d.confirmed && d.source !== 'typed' && d.source !== 'laser') {
    return [{ rule: 'confirmed-needs-measurement', path, message: `only typed or laser values can be confirmed, this one came from ${d.source}` }]
  }
  return []
}

function checkWall(wall: Wall, path: string, cornerIds: ReadonlySet<string>, wallHeight: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [
    ...checkConfirmed(wall.length, `${path}.length`),
    ...checkConfirmed(wall.thickness, `${path}.thickness`),
  ]
  for (const end of ['from', 'to'] as const) {
    if (!cornerIds.has(wall[end])) {
      issues.push({ rule: 'wall-corner-exists', path: `${path}.${end}`, message: `wall ${wall.id} points to corner "${wall[end]}", which is not on this floor` })
    }
  }
  if (wall.from === wall.to) {
    issues.push({ rule: 'wall-distinct-corners', path, message: `wall ${wall.id} starts and ends at corner ${wall.from}` })
  }
  if (wall.length.value <= 0) {
    issues.push({ rule: 'wall-length-positive', path: `${path}.length`, message: `wall ${wall.id} length must be above 0, got ${wall.length.value}` })
  }
  if (wall.thickness.value <= 0) {
    issues.push({ rule: 'wall-thickness-positive', path: `${path}.thickness`, message: `wall ${wall.id} thickness must be above 0, got ${wall.thickness.value}` })
  }
  wall.openings.forEach((o, oi) => {
    const op = `${path}.openings.${oi}`
    issues.push(...checkConfirmed(o.offset, `${op}.offset`), ...checkConfirmed(o.width, `${op}.width`))
    if (o.anchorCorner !== wall.from && o.anchorCorner !== wall.to) {
      issues.push({ rule: 'opening-anchor', path: `${op}.anchorCorner`, message: `opening ${o.id} is anchored to corner ${o.anchorCorner}, which is not an end of wall ${wall.id}` })
    }
    if (o.width.value <= 0) {
      issues.push({ rule: 'opening-width-positive', path: `${op}.width`, message: `opening ${o.id} width must be above 0` })
    }
    if (o.offset.value < 0 || o.offset.value + o.width.value > wall.length.value + EPS_MM) {
      issues.push({ rule: 'opening-fits', path: op, message: `opening ${o.id} (offset ${o.offset.value}, width ${o.width.value}) does not fit in wall ${wall.id} (${wall.length.value} mm)` })
    }
    if (o.sill >= o.head) {
      issues.push({ rule: 'opening-sill-below-head', path: op, message: `opening ${o.id} sill ${o.sill} must be below head ${o.head}` })
    }
    if (o.head > wallHeight) {
      issues.push({ rule: 'opening-within-height', path: `${op}.head`, message: `opening ${o.id} head ${o.head} is above the wall height ${wallHeight}` })
    }
  })
  return issues
}
