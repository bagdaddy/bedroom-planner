// Tiny 2D vector helpers. Points are plain {x, y} in millimetres.
export type Vec = { readonly x: number; readonly y: number }

export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k })
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x
export const len = (a: Vec): number => Math.hypot(a.x, a.y)
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y)
export const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** Parameter t of the closest point on segment ab to p (clamped to 0..1), and the distance to it. */
export function projectOnSegment(p: Vec, a: Vec, b: Vec): { t: number; distance: number; point: Vec } {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2))
  const point = lerp(a, b, t)
  return { t, distance: dist(p, point), point }
}

/** Direction of b from a in degrees, 0..360, counter-clockwise from +x. */
export function heading(a: Vec, b: Vec): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  return deg < 0 ? deg + 360 : deg
}
