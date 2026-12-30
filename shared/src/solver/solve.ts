// solveFloor: straighten and fit one floor, or report why its measurements cannot all be true.
import type { Floor, Wall } from '../model/schema'
import { dim } from '../model/dim'
import { followWall } from '../model/openings'
import { deriveRooms } from '../rooms/rooms'
import { pointInPolygon } from '../geometry/polygon'
import { buildProblem, type BuildOptions, type Problem, type Term } from './terms'
import { levenbergMarquardt } from './lm'
import { anchorOf, components, interiorAngle, otherEnd, wallsAt } from './structure'

export type Involved = { kind: 'length' | 'angle' | 'measurement' | 'opening'; id: string; residual: number }
export type Cause =
  | { kind: 'typo'; target: 'length' | 'measurement'; id: string; impliedValue: number }
  | { kind: 'not-square'; cornerIds: string[]; askDiagonal: { a: string; b: string } }
export type Contradiction = { message: string; involved: Involved[]; causes: Cause[] }

export type SolveResult =
  | { ok: true; floor: Floor; snapped: string[]; iterations: number }
  | { ok: false; contradiction: Contradiction }

const RAD = 180 / Math.PI
/** A wall shorter than this after solving has collapsed. */
const MIN_WALL_MM = 1
/** A not-square explanation is offered only if it bends the drawing at most this many times more than the least-bending one. */
const PLAUSIBLE_COST_FACTOR = 3
/** Absolute slack (in χ², i.e. squared σ) so near-zero costs still compare sensibly. */
const PLAUSIBLE_COST_SLACK = 0.1
/** The cause search tries only the most strained values and corners, to stay within the UI budget. */
const MAX_TYPO_CANDIDATES = 4
const MAX_CORNER_CANDIDATES = 5
/** Cause search gives up after this many re-solves. */
const MAX_CAUSE_SOLVES = 16

type Fit = { problem: Problem; x: Float64Array; converged: boolean; iterations: number; involved: Involved[]; cost: number }

function positions(p: Problem, x: Float64Array): Map<string, { x: number; y: number }> {
  const out = new Map(p.fixed)
  p.vars.forEach((id, i) => out.set(id, { x: x[2 * i]!, y: x[2 * i + 1]! }))
  return out
}

/** One solve with hard terms at their tolerance: small disagreements are shared out, large ones exceed 2σ. */
function fit(floor: Floor, opts: BuildOptions = {}, start?: Float64Array): Fit {
  const problem = buildProblem(floor, opts)
  // a cause-search re-solve differs from the failed fit by one term: start from where that ended
  const x0 = start && start.length === problem.x0.length ? start : problem.x0
  const r = levenbergMarquardt(problem.terms, x0)
  return { problem, x: r.x, converged: r.converged, iterations: r.iterations, involved: violations(floor, problem, r.x), cost: r.cost }
}

function termKind(t: Term): Involved['kind'] {
  return t.kind === 'heading' ? 'angle' : t.kind
}

/** Hard terms off by more than their threshold, and walls that collapsed or turned inside out. */
function violations(floor: Floor, problem: Problem, x: Float64Array): Involved[] {
  const out: Involved[] = problem.terms
    .filter((t) => t.hard && Math.abs(t.residual(x)) > t.threshold)
    .map((t) => ({ kind: termKind(t), id: t.ref, residual: t.kind === 'angle' || t.kind === 'heading' ? t.residual(x) * RAD : t.residual(x) }))
  const pos = positions(problem, x)
  const before = new Map(floor.corners.map((c) => [c.id, c]))
  for (const w of floor.walls) {
    const a = pos.get(w.from)
    const b = pos.get(w.to)
    const a0 = before.get(w.from)!
    const b0 = before.get(w.to)!
    if (!a || !b) continue
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const flipped = (b.x - a.x) * (b0.x - a0.x) + (b.y - a.y) * (b0.y - a0.y) < 0
    if (len < MIN_WALL_MM || flipped) out.push({ kind: 'length', id: w.id, residual: -len })
  }
  return out
}

export function solveFloor(floor: Floor): SolveResult {
  if (floor.walls.length === 0) return { ok: true, floor, snapped: [], iterations: 0 }
  const f = fit(floor)
  if (!f.converged || f.involved.length > 0) {
    const c = explain(floor, f)
    if (f.converged || c.causes.length > 0) return { ok: false, contradiction: c }
    return { ok: false, contradiction: { message: 'did not converge: the plan did not settle; check for walls drawn on top of each other.', involved: [], causes: [] } }
  }

  const solved = applyFit(floor, f)
  const openingIssue = openingsThatNoLongerFit(solved)
  if (openingIssue.length > 0) {
    return { ok: false, contradiction: { message: `A measured door or window no longer fits its wall (${openingIssue.map((i) => i.id).join(', ')}).`, involved: openingIssue, causes: [] } }
  }
  const snapped = [...new Set(f.problem.pairs.filter((p) => p.snapTo !== undefined && !floor.corners.find((c) => c.id === p.corner)?.snapOff).map((p) => p.corner))]
  return { ok: true, floor: solved, snapped, iterations: f.iterations }
}

const fold = (deg: number) => (deg > 180 ? 360 - deg : deg)

function applyFit(floor: Floor, f: Fit): Floor {
  const pos = positions(f.problem, f.x)
  const corners = floor.corners.map((c) => ({ ...c, ...(pos.get(c.id) ?? {}) }))
  const geo = new Map(corners.map((c) => [c.id, c]))
  const walls: Wall[] = floor.walls.map((w) => {
    if (w.length.confirmed) return w
    const a = geo.get(w.from)!
    const b = geo.get(w.to)!
    const next = Math.hypot(b.x - a.x, b.y - a.y)
    return {
      ...w,
      drawnLength: w.drawnLength ?? w.length.value,
      length: dim(next, w.length.source),
      openings: w.openings.map((o) => followWall(o, w.length.value, next)),
    }
  })
  // Openings on confirmed walls only move if their wall's stored length changed (it did not), so they stay.
  const draft: Floor = { ...floor, corners, walls }
  const interior = interiorAngles(draft)
  const pairByCorner = new Map(f.problem.pairs.filter((p) => p.twoWall).map((p) => [p.corner, p]))
  const drawnByCorner = new Map<string, { a: string; b: string; deg: number }[]>()
  for (const p of f.problem.pairs) drawnByCorner.set(p.corner, [...(drawnByCorner.get(p.corner) ?? []), { a: p.a, b: p.b, deg: p.drawn }])
  return {
    ...draft,
    anchorCornerIds: anchorsToKeep(floor),
    corners: corners.map((c) => {
      const pair = pairByCorner.get(c.id)
      const value = interior.get(c.id) ?? (pair ? pair.current : c.angle.value)
      const angle = c.angle.confirmed ? c.angle : { ...c.angle, value }
      // keep stored pairs that are not held now (e.g. a stub was added) so they are not re-drawn later
      const held = drawnByCorner.get(c.id) ?? []
      const here = new Set(floor.walls.filter((w) => w.from === c.id || w.to === c.id).map((w) => w.id))
      const kept = (c.drawn ?? []).filter((d) => here.has(d.a) && here.has(d.b) && !held.some((h) => (h.a === d.a && h.b === d.b) || (h.a === d.b && h.b === d.a)))
      const drawn = [...held, ...kept]
      if (!pair) {
        const { snap: _old, ...rest } = c
        return drawn.length > 0 ? { ...rest, angle, drawn } : { ...rest, angle }
      }
      const { snap: _old, ...rest } = c
      return pair.snapTo !== undefined && !c.snapOff
        ? { ...rest, angle, drawn, snap: { to: fold(pair.snapTo), drawn: Math.round(fold(pair.drawn) * 10) / 10 } }
        : { ...rest, angle, drawn }
    }),
  }
}

/** Stored anchors, plus one for each group of walls that has a typed wall but no anchor yet. */
function anchorsToKeep(floor: Floor): string[] {
  const added = components(floor)
    .filter((comp) => !floor.anchorCornerIds.some((a) => comp.includes(a)))
    .filter((comp) => floor.walls.some((w) => w.length.confirmed && comp.includes(w.from)))
    .map((comp) => anchorOf(floor, comp))
  return [...floor.anchorCornerIds, ...added]
}

/** Interior angle at each corner on a room boundary. */
function interiorAngles(floor: Floor): Map<string, number> {
  const pos = new Map(floor.corners.map((c) => [c.id, c]))
  const out = new Map<string, number>()
  for (const room of deriveRooms(floor)) {
    const ids = room.cornerIds
    ids.forEach((id, i) => {
      if (out.has(id)) return
      const prev = pos.get(ids[(i - 1 + ids.length) % ids.length]!)!
      const next = pos.get(ids[(i + 1) % ids.length]!)!
      out.set(id, interiorAngle(prev, pos.get(id)!, next))
    })
  }
  return out
}

function openingsThatNoLongerFit(floor: Floor): Involved[] {
  return floor.walls.flatMap((w) =>
    w.openings.filter((o) => o.offset.value + o.width.value > w.length.value + 1e-6 || o.offset.value < 0).map((o) => ({ kind: 'opening' as const, id: o.id, residual: o.offset.value + o.width.value - w.length.value })),
  )
}

// ---- explaining a contradiction ----

function explain(floor: Floor, f: Fit): Contradiction {
  let budget = MAX_CAUSE_SOLVES
  const consistent = (opts: BuildOptions): Fit | null => {
    if (budget-- <= 0) return null
    const g = fit(floor, opts, f.x)
    return g.converged && g.involved.length === 0 ? g : null
  }
  const causes: Cause[] = []

  // 1. A typo: leaving one confirmed value out makes the rest fit.
  const typoIds: Involved[] = []
  for (const cand of confirmedValuesNear(floor, f)) {
    const termId = cand.kind === 'length' ? `len:${cand.id}` : `meas:${cand.id}`
    const g = consistent({ drop: new Set([termId]) })
    if (!g) continue
    const pos = positions(g.problem, g.x)
    const [a, b] = endsOf(floor, cand)
    const pa = pos.get(a)!
    const pb = pos.get(b)!
    const implied = Math.hypot(pb.x - pa.x, pb.y - pa.y)
    causes.push({ kind: 'typo', target: cand.kind, id: cand.id, impliedValue: Math.round(implied) })
    typoIds.push({ kind: cand.kind, id: cand.id, residual: cand.value - implied })
  }

  // 2. A corner that is not square: freeing one snapped corner, or two joined by a wall, makes it
  // fit. Only the explanations that bend the drawing least are offered.
  const candidates = snappedCornersNear(floor, f)
  const found: { cause: Cause; cost: number }[] = []
  for (const c of candidates) {
    const g = consistent({ free: new Set([c]) })
    const d = g && diagonalAcross(floor, c, null)
    if (g && d) found.push({ cause: { kind: 'not-square', cornerIds: [c], askDiagonal: d }, cost: g.cost })
  }
  if (found.length === 0) {
    const cand = new Set(candidates)
    for (const w of floor.walls) {
      if (!cand.has(w.from) || !cand.has(w.to)) continue
      const g = consistent({ free: new Set([w.from, w.to]) })
      const d = g && (diagonalAcross(floor, w.from, w.to) ?? diagonalAcross(floor, w.to, w.from))
      if (g && d) found.push({ cause: { kind: 'not-square', cornerIds: [w.from, w.to], askDiagonal: d }, cost: g.cost })
    }
  }
  const least = Math.min(...found.map((x) => x.cost))
  causes.push(...found.filter((x) => x.cost <= PLAUSIBLE_COST_FACTOR * least + PLAUSIBLE_COST_SLACK).sort((a, b) => a.cost - b.cost).map((x) => x.cause))

  const involved = [...typoIds, ...f.involved.filter((i) => !typoIds.some((t) => t.id === i.id))]
  const names = (typoIds.length > 0 ? typoIds : involved).map((i) => describe(floor, i)).join(', ')
  return { message: `These measurements cannot all be true: ${names}.`, involved, causes }
}

function endsOf(floor: Floor, inv: { kind: Involved['kind']; id: string }): [string, string] {
  if (inv.kind === 'measurement') {
    const m = floor.measurements.find((x) => x.id === inv.id)!
    return [m.a, m.b]
  }
  const w = floor.walls.find((x) => x.id === inv.id)!
  return [w.from, w.to]
}

function describe(floor: Floor, inv: Involved): string {
  if (inv.kind === 'length') {
    const w = floor.walls.find((x) => x.id === inv.id)
    return w ? `wall ${w.id} (${Math.round(w.length.value)} mm)` : inv.id
  }
  if (inv.kind === 'measurement') {
    const m = floor.measurements.find((x) => x.id === inv.id)
    return m ? `measurement ${m.id} (${Math.round(m.value.value)} mm)` : inv.id
  }
  return `${inv.kind} at ${inv.id}`
}

/** Components of the wall graph that hold a violated term (all of them when the fit did not settle). */
function touchedComponents(floor: Floor, f: Fit): string[][] {
  if (!f.converged) return components(floor)
  const touched = new Set<string>()
  for (const inv of f.involved) {
    if (inv.kind === 'length' || inv.kind === 'measurement') endsOf(floor, inv).forEach((id) => touched.add(id))
    else touched.add(inv.id)
  }
  return components(floor).filter((c) => c.some((id) => touched.has(id)))
}

/** Confirmed wall lengths and measurements in the touched components. */
function confirmedValuesNear(floor: Floor, f: Fit): { kind: 'length' | 'measurement'; id: string; value: number }[] {
  const inComp = new Set(touchedComponents(floor, f).flat())
  const all = [
    ...floor.walls.filter((w) => w.length.confirmed && inComp.has(w.from)).map((w) => ({ kind: 'length' as const, id: w.id, value: w.length.value, term: `len:${w.id}` })),
    ...floor.measurements.filter((m) => m.value.confirmed && inComp.has(m.a)).map((m) => ({ kind: 'measurement' as const, id: m.id, value: m.value.value, term: `meas:${m.id}` })),
  ]
  // the values the failed fit strains most are the likely typos; try only those
  const strain = standardizedResiduals(f)
  return all
    .sort((a, b) => (strain.get(b.term) ?? 0) - (strain.get(a.term) ?? 0))
    .slice(0, MAX_TYPO_CANDIDATES)
    .map(({ term: _t, ...rest }) => rest)
}

/** |residual / σ| of every term at the failed fit. */
function standardizedResiduals(f: Fit): Map<string, number> {
  return new Map(f.problem.terms.map((t) => [t.id, Math.abs(t.residual(f.x) / t.sigma)]))
}

/** Snapped corners in the component(s) that hold the involved terms. */
function snappedCornersNear(floor: Floor, f: Fit): string[] {
  const comps = touchedComponents(floor, f)
  const inComp = new Set(comps.flat())
  const anchors = new Set(comps.map((c) => anchorOf(floor, c)))
  const snapped = new Set(f.problem.pairs.filter((p) => p.snapTo !== undefined && inComp.has(p.corner)).map((p) => p.corner))
  // rank by how hard the failed fit strains the corner's held angles; the anchor goes last on ties
  const strain = standardizedResiduals(f)
  const cornerStrain = (c: string) => Math.max(0, ...f.problem.terms.filter((t) => t.kind === 'angle' && t.ref === c).map((t) => strain.get(t.id) ?? 0))
  return [...snapped]
    .sort((a, b) => cornerStrain(b) - cornerStrain(a) || Number(anchors.has(a)) - Number(anchors.has(b)))
    .slice(0, MAX_CORNER_CANDIDATES)
}

/**
 * The diagonal to ask for across corner c: its two neighbours. For a pair (c, then d along a wall),
 * c's other neighbour to d. Only diagonals whose midpoint lies inside a room are offered.
 */
function diagonalAcross(floor: Floor, c: string, d: string | null): { a: string; b: string } | null {
  const at = wallsAt(floor)
  const neighbours = (at.get(c) ?? []).map((w) => otherEnd(w, c))
  const a = d === null ? neighbours[0] : neighbours.find((n) => n !== d)
  const b = d === null ? neighbours[1] : d
  if (!a || !b || a === b) return null
  const pos = new Map(floor.corners.map((k) => [k.id, k]))
  const pa = pos.get(a)!
  const pb = pos.get(b)!
  const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
  return deriveRooms(floor).some((r) => pointInPolygon(mid, r.polygon)) ? { a, b } : null
}
