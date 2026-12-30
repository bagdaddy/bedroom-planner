// Pan and zoom: world is millimetres, screen is CSS pixels. Pure functions over a small view state.
export type View = { readonly scale: number; readonly tx: number; readonly ty: number }
export type Pt = { readonly x: number; readonly y: number }

/** px per mm. 0.1 shows a 4 m room as 400 px. */
export const DEFAULT_VIEW: View = { scale: 0.1, tx: 80, ty: 80 }
export const MIN_SCALE = 0.01
export const MAX_SCALE = 2

export const toScreen = (v: View, p: Pt): Pt => ({ x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty })
export const toWorld = (v: View, p: Pt): Pt => ({ x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale })

export function pan(v: View, dx: number, dy: number): View {
  return { ...v, tx: v.tx + dx, ty: v.ty + dy }
}

/** Zoom by factor, keeping the world point under `at` (screen px) fixed. */
export function zoomAt(v: View, factor: number, at: Pt): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
  const world = toWorld(v, at)
  return { scale, tx: at.x - world.x * scale, ty: at.y - world.y * scale }
}

/** A view that fits the box (world mm) into a screen of w x h px with padding. */
export function fitView(box: { minX: number; minY: number; maxX: number; maxY: number }, w: number, h: number, pad = 60): View {
  const bw = Math.max(1, box.maxX - box.minX)
  const bh = Math.max(1, box.maxY - box.minY)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh)))
  return { scale, tx: (w - bw * scale) / 2 - box.minX * scale, ty: (h - bh * scale) / 2 - box.minY * scale }
}
