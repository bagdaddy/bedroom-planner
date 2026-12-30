// Small builders for test plans. Coordinates in millimetres.
import { dim } from '../model/dim'
import type { Corner, Floor, Opening, Project, Source, Wall } from '../model/schema'

export type Pt = readonly [number, number]

/** A closed polygon room as corners c1..cn and walls w1..wn (wi joins ci to c(i+1)). */
export function polygonFloor(points: readonly Pt[], opts: { source?: Source; prefix?: string; id?: string } = {}): Floor {
  const source = opts.source ?? 'sketch'
  const p = opts.prefix ?? ''
  const corners: Corner[] = points.map(([x, y], i) => ({
    id: `${p}c${i + 1}`,
    x,
    y,
    angle: dim(90, source),
  }))
  const walls: Wall[] = points.map((_, i) => {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    return {
      id: `${p}w${i + 1}`,
      from: `${p}c${i + 1}`,
      to: `${p}c${((i + 1) % points.length) + 1}`,
      length: dim(Math.hypot(b[0] - a[0], b[1] - a[1]), source),
      thickness: dim(100, source),
      carriesFurniture: false,
      openings: [],
    }
  })
  return {
    id: opts.id ?? 'f1',
    name: 'Ground floor',
    elevation: 0,
    wallHeight: 2700,
    slabThickness: 200,
    referencePoint: { x: 0, y: 0 },
    corners,
    walls,
    roomHeights: {},
    measurements: [],
    anchorCornerIds: [], recheck: [],
  }
}

export function projectOf(...floors: Floor[]): Project {
  return { id: 'p1', name: 'Test flat', startedFrom: 'sketch', floors }
}

export function rectangle(w: number, h: number, source: Source = 'sketch'): Project {
  return projectOf(polygonFloor([[0, 0], [w, 0], [w, h], [0, h]], { source }))
}

export function door(id: string, anchorCorner: string, offset: number, width = 800): Opening {
  return {
    id,
    kind: 'door',
    anchorCorner,
    offset: dim(offset, 'sketch'),
    width: dim(width, 'sketch'),
    sill: 0,
    head: 2100,
  }
}

/** n × n rooms of 3000 mm, slightly jittered; walls h{col}_{row} and v{col}_{row}; 2n(n+1) walls. */
export function gridFloor(n: number, typedValue: (id: string) => number | null): Floor {
  const jitter = (i: number) => 25 * Math.sin(i * 1.9)
  const corners = Array.from({ length: (n + 1) * (n + 1) }, (_, k) => {
    const col = k % (n + 1)
    const row = Math.floor(k / (n + 1))
    return { id: `p${col}_${row}`, x: col * 3000 + jitter(k), y: row * 3000 + jitter(k + 11), angle: dim(90, 'sketch') }
  })
  const wall = (id: string, from: string, to: string) => {
    const v = typedValue(id)
    return { id, from, to, length: v === null ? dim(3000, 'sketch') : dim(v, 'typed'), thickness: dim(100, 'sketch'), carriesFurniture: false, openings: [] }
  }
  const walls = []
  for (let row = 0; row <= n; row++) for (let col = 0; col < n; col++) walls.push(wall(`h${col}_${row}`, `p${col}_${row}`, `p${col + 1}_${row}`))
  for (let col = 0; col <= n; col++) for (let row = 0; row < n; row++) walls.push(wall(`v${col}_${row}`, `p${col}_${row}`, `p${col}_${row + 1}`))
  return { ...polygonFloor([[0, 0], [1, 0], [1, 1]]), corners, walls }
}
