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
    anchorCornerIds: [],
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
