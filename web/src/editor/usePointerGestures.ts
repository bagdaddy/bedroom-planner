// Turns raw pointer events into taps, drags and two-finger pinch/pan. Works for mouse, pen and touch.
import { useRef } from 'react'

export type Gesture = {
  onTap: (p: { x: number; y: number }, target: Element) => void
  onDragStart: (p: { x: number; y: number }, target: Element) => boolean
  onDragMove: (p: { x: number; y: number }, delta: { x: number; y: number }) => void
  onDragEnd: (p: { x: number; y: number }) => void
  onPinch: (factor: number, center: { x: number; y: number }, pan: { x: number; y: number }) => void
  onHover?: (p: { x: number; y: number }) => void
}

/** Movement below this many px is a tap, not a drag. */
const TAP_SLOP_PX = 6

export function usePointerGestures(g: Gesture) {
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef<{ x: number; y: number; target: Element; dragging: boolean; claimed: boolean } | null>(null)
  const pinch = useRef<{ dist: number; center: { x: number; y: number } } | null>(null)

  const local = (e: React.PointerEvent<Element>) => {
    const rect = (e.currentTarget as Element).getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const pinchState = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return null
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }

  return {
    onPointerDown: (e: React.PointerEvent<Element>) => {
      const p = local(e)
      ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
      pointers.current.set(e.pointerId, p)
      if (pointers.current.size === 2) {
        start.current = null
        pinch.current = pinchState()
        return
      }
      start.current = { ...p, target: e.target as Element, dragging: false, claimed: false }
    },
    onPointerMove: (e: React.PointerEvent<Element>) => {
      const p = local(e)
      if (!pointers.current.has(e.pointerId)) {
        g.onHover?.(p)
        return
      }
      const last = pointers.current.get(e.pointerId)!
      pointers.current.set(e.pointerId, p)
      if (pointers.current.size === 2 && pinch.current) {
        const now = pinchState()
        if (now && pinch.current.dist > 0) {
          g.onPinch(now.dist / pinch.current.dist, now.center, { x: now.center.x - pinch.current.center.x, y: now.center.y - pinch.current.center.y })
          pinch.current = now
        }
        return
      }
      const s = start.current
      if (!s) return
      if (!s.dragging && Math.hypot(p.x - s.x, p.y - s.y) > TAP_SLOP_PX) {
        s.dragging = true
        s.claimed = g.onDragStart({ x: s.x, y: s.y }, s.target)
      }
      if (s.dragging) g.onDragMove(p, { x: p.x - last.x, y: p.y - last.y })
      g.onHover?.(p)
    },
    onPointerUp: (e: React.PointerEvent<Element>) => {
      const p = local(e)
      pointers.current.delete(e.pointerId)
      if (pointers.current.size < 2) pinch.current = null
      const s = start.current
      start.current = null
      if (!s) return
      if (s.dragging) g.onDragEnd(p)
      else g.onTap(p, s.target)
    },
    onPointerCancel: (e: React.PointerEvent<Element>) => {
      pointers.current.delete(e.pointerId)
      pinch.current = null
      start.current = null
    },
  }
}
