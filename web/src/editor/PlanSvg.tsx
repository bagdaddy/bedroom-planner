// Renders one floor as SVG. Every wall, corner and opening is its own node with a data-* id,
// so browser tests can find and assert on them.
import { memo } from 'react'
import { deriveRooms, startFromWallStart, type Floor, type Wall } from '@designi/shared'
import { toScreen, type View } from './viewport'

const ROOM_TINTS = ['var(--room-1)', 'var(--room-2)', 'var(--room-3)', 'var(--room-4)']
const MIN_WALL_PX = 5

export type WallState = 'confirmed' | 'unsure' | 'asking'

export function wallState(w: Wall, askingWallId: string | null): WallState {
  if (w.id === askingWallId) return 'asking'
  return w.length.confirmed ? 'confirmed' : 'unsure'
}

type Props = {
  floor: Floor
  view: View
  selectedId: string | null
  askingWallId?: string | null
  /** Show unsure walls dashed (measuring mode). In drawing mode every wall is drawn solid. */
  showConfidence?: boolean
  ghost?: Floor | null
  /** The floor below, drawn faintly to line this one up with (drawing mode). */
  below?: Floor | null
}

function formatArea(mm2: number): string {
  return `${(mm2 / 1_000_000).toFixed(1)} m²`
}

export const PlanSvg = memo(function PlanSvg({ floor, view, selectedId, askingWallId = null, showConfidence = false, ghost = null, below = null }: Props) {
  const pos = new Map(floor.corners.map((c) => [c.id, toScreen(view, c)]))
  const rooms = deriveRooms(floor)
  return (
    <g>
      {below && <GhostOutline floor={below} view={view} layer="floor-below" />}
      {ghost && <GhostOutline floor={ghost} view={view} />}
      <g data-layer="rooms">
        {rooms.map((r, i) => {
          const pts = r.polygon.map((p) => toScreen(view, p))
          const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
          const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
          return (
            <g key={r.id} data-room-id={r.id} data-selected={r.id === selectedId || undefined}>
              <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill={ROOM_TINTS[i % ROOM_TINTS.length]} stroke={r.id === selectedId ? 'var(--wall-active)' : 'none'} strokeWidth={3} />
              <text x={cx} y={cy} textAnchor="middle" className="mono" fontSize={12} fill="var(--muted)" data-room-area>
                {formatArea(r.netArea)}
              </text>
            </g>
          )
        })}
      </g>
      <g data-layer="walls">
        {floor.walls.map((w) => {
          const a = pos.get(w.from)
          const b = pos.get(w.to)
          if (!a || !b) return null
          const state = showConfidence ? wallState(w, askingWallId) : 'confirmed'
          const width = Math.max(MIN_WALL_PX, w.thickness.value * view.scale) + (state === 'asking' ? 4 : 0)
          const stroke = state === 'asking' ? 'var(--wall-active)' : state === 'unsure' ? 'var(--wall-unsure)' : 'var(--ink)'
          const selected = w.id === selectedId
          return (
            <g key={w.id} data-wall-id={w.id} data-state={state} data-selected={selected || undefined}>
              {selected && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--wall-active)" strokeWidth={width + 10} strokeOpacity={0.25} strokeLinecap="round" />}
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={width}
                strokeLinecap="square"
                strokeDasharray={state === 'unsure' ? `${width * 1.6} ${width}` : undefined}
              />
              {/* Wide transparent hit area so a finger can grab the wall. */}
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={Math.max(44, width)} data-hit="wall" data-id={w.id} />
              {w.openings.map((o) => {
                const start = startFromWallStart(w, o) / w.length.value
                const end = (startFromWallStart(w, o) + o.width.value) / w.length.value
                const p1 = { x: a.x + (b.x - a.x) * start, y: a.y + (b.y - a.y) * start }
                const p2 = { x: a.x + (b.x - a.x) * end, y: a.y + (b.y - a.y) * end }
                return (
                  <g key={o.id} data-opening-id={o.id} data-kind={o.kind} data-selected={o.id === selectedId || undefined}>
                    <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={o.kind === 'window' ? 'var(--surface)' : '#FBFBF8'} strokeWidth={width + 2} />
                    {o.kind === 'window' && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="var(--ink)" strokeWidth={1.6} />}
                    {o.id === selectedId && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="var(--wall-active)" strokeWidth={3} />}
                    <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={44} data-hit="opening" data-id={o.id} />
                  </g>
                )
              })}
            </g>
          )
        })}
      </g>
      {showConfidence && (
        <g data-layer="wall-numbers" pointerEvents="none">
          {floor.walls.map((w, i) => {
            const a = pos.get(w.from)
            const b = pos.get(w.to)
            if (!a || !b) return null
            return (
              <g key={w.id} data-wall-number={i + 1} transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`}>
                <circle r={11} fill="var(--surface)" stroke="var(--line)" />
                <text textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600} fill="var(--ink)">{i + 1}</text>
              </g>
            )
          })}
        </g>
      )}
      {!showConfidence && floor.referencePoint && (() => {
        const r = toScreen(view, floor.referencePoint)
        return (
          <g data-layer="reference-point" pointerEvents="none" transform={`translate(${r.x} ${r.y})`}>
            <circle r={9} fill="none" stroke="var(--primary)" strokeWidth={2} />
            <line x1={-14} x2={14} stroke="var(--primary)" strokeWidth={1.5} />
            <line y1={-14} y2={14} stroke="var(--primary)" strokeWidth={1.5} />
          </g>
        )
      })()}
      <g data-layer="corners">
        {floor.corners.map((c) => {
          const p = pos.get(c.id)!
          const selected = c.id === selectedId
          return (
            <g key={c.id} data-corner-id={c.id} data-selected={selected || undefined}>
              <circle cx={p.x} cy={p.y} r={selected ? 9 : 5} fill="var(--surface)" stroke={selected ? 'var(--wall-active)' : 'var(--ink)'} strokeWidth={selected ? 4 : 2} />
              <circle cx={p.x} cy={p.y} r={22} fill="transparent" data-hit="corner" data-id={c.id} />
            </g>
          )
        })}
      </g>
    </g>
  )
})

function GhostOutline({ floor, view, layer = 'ghost' }: { floor: Floor; view: View; layer?: string }) {
  const pos = new Map(floor.corners.map((c) => [c.id, toScreen(view, c)]))
  return (
    <g data-layer={layer} opacity={0.35} className="ghost" pointerEvents="none">
      {floor.walls.map((w) => {
        const a = pos.get(w.from)
        const b = pos.get(w.to)
        return a && b ? <line key={w.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--muted)" strokeWidth={2} strokeDasharray="4 4" /> : null
      })}
    </g>
  )
}
