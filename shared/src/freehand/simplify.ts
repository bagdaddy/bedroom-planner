// Freehand strokes to straight segments: Ramer–Douglas–Peucker, closing, collinear merge.
type P = { readonly x: number; readonly y: number }

export type Stroke = { points: { x: number; y: number }[]; closed: boolean }

/** RDP tolerance: the larger of this and a fraction of the stroke's size. */
const MIN_EPSILON_MM = 150
const EPSILON_FRACTION = 0.03
/** The stroke closes when its end comes back this near its start. */
const MIN_CLOSE_MM = 300
const CLOSE_FRACTION = 0.1
/** A vertex turning less than this is merged into a straight line. */
const STRAIGHT_TURN_DEG = 20
/** Segments shorter than this fraction of the outline are folded into their neighbours. */
const SHORT_FRACTION = 0.05
/** Strokes smaller than this are taps, not walls. */
const MIN_SIZE_MM = 200

const dist = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y)

function distanceToSegment(p: P, a: P, b: P): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  if (l2 === 0) return dist(p, a)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function rdp(points: readonly P[], epsilon: number): P[] {
  if (points.length < 3) return [...points]
  const first = points[0]!
  const last = points[points.length - 1]!
  let worst = 0
  let index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i]!, first, last)
    if (d > worst) {
      worst = d
      index = i
    }
  }
  if (worst <= epsilon) return [first, last]
  return [...rdp(points.slice(0, index + 1), epsilon).slice(0, -1), ...rdp(points.slice(index), epsilon)]
}

function turnDeg(prev: P, cur: P, next: P): number {
  const a = Math.atan2(cur.y - prev.y, cur.x - prev.x)
  const b = Math.atan2(next.y - cur.y, next.x - cur.x)
  let d = Math.abs(b - a) * (180 / Math.PI)
  if (d > 180) d = 360 - d
  return d
}

/** Remove one vertex at a time: the straightest, or an end of the shortest segment, until none qualifies. */
function tidy(points: P[], closed: boolean): P[] {
  let pts = points
  for (;;) {
    const n = pts.length
    if (n < (closed ? 4 : 3)) return pts
    const perimeter = pts.reduce((s, p, i) => (i === n - 1 && !closed ? s : s + dist(p, pts[(i + 1) % n]!)), 0)
    const inner = (i: number) => closed || (i > 0 && i < n - 1)
    let drop = -1
    let best = STRAIGHT_TURN_DEG
    for (let i = 0; i < n; i++) {
      if (!inner(i)) continue
      const t = turnDeg(pts[(i - 1 + n) % n]!, pts[i]!, pts[(i + 1) % n]!)
      if (t < best) {
        best = t
        drop = i
      }
    }
    if (drop < 0) {
      let shortest = SHORT_FRACTION * perimeter
      for (let i = 0; i < n; i++) {
        if (!closed && i === n - 1) continue
        const len = dist(pts[i]!, pts[(i + 1) % n]!)
        if (len >= shortest) continue
        // drop whichever end turns less, keeping the stroke's ends
        const j = (i + 1) % n
        const ti = inner(i) ? turnDeg(pts[(i - 1 + n) % n]!, pts[i]!, pts[j]!) : Infinity
        const tj = inner(j) ? turnDeg(pts[i]!, pts[j]!, pts[(j + 1) % n]!) : Infinity
        if (ti === Infinity && tj === Infinity) continue
        shortest = len
        drop = ti <= tj ? i : j
      }
    }
    if (drop < 0) return pts
    pts = pts.filter((_, i) => i !== drop)
  }
}

export function simplifyStroke(input: readonly P[]): Stroke {
  const pts = input.filter((p, i) => i === 0 || dist(p, input[i - 1]!) > 1)
  if (pts.length < 2) return { points: [], closed: false }
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  if (size < MIN_SIZE_MM) return { points: [], closed: false }

  const closed = pts.length > 3 && dist(pts[0]!, pts[pts.length - 1]!) <= Math.max(MIN_CLOSE_MM, CLOSE_FRACTION * size)
  let simple = rdp(pts, Math.max(MIN_EPSILON_MM, EPSILON_FRACTION * size))
  if (closed) {
    simple = simple.slice(0, -1)
    if (simple.length < 3) return { points: [], closed: false }
  }
  const out = tidy(simple, closed)
  return { points: out.map((p) => ({ x: p.x, y: p.y })), closed: closed && out.length >= 3 }
}
