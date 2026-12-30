// W3-4: 3D DXF, wall meshes with openings, on layers by floor and element type, true scale.
import { describe, expect, it } from 'vitest'
import { dxf3d } from './dxf3d'
import { entities, headerVar, layerNames, num, type DxfEntity } from './dxfRead'
import { EXPORT_PLANS } from '../test-fixtures/exportPlans'

const corners = (e: DxfEntity) => [0, 1, 2, 3].map((i) => ({ x: num(e, 10 + i), y: num(e, 20 + i), z: num(e, 30 + i) }))

describe('3D DXF export', () => {
  const one = () => entities(dxf3d(EXPORT_PLANS['one-room']!()))

  it('is in millimetres with wall, door and window layers per floor', () => {
    const text = dxf3d(EXPORT_PLANS['two-floors']!())
    expect(headerVar(text, '$INSUNITS')).toBe('4')
    expect(layerNames(text)).toEqual(expect.arrayContaining(['F1-A-WALL', 'F1-A-DOOR', 'F1-A-GLAZ', 'F2-A-WALL', 'F2-A-GLAZ']))
    const es = entities(text)
    const zs = (layer: string) => es.filter((e) => e.layer === layer).flatMap((e) => corners(e).map((c) => c.z))
    expect([Math.min(...zs('F1-A-WALL')), Math.max(...zs('F1-A-WALL'))]).toEqual([0, 2700])
    expect([Math.min(...zs('F2-A-WALL')), Math.max(...zs('F2-A-WALL'))]).toEqual([2900, 6000])
  })

  it('is at true scale and not mirrored', () => {
    const pts = one().filter((e) => e.layer === 'F1-A-WALL').flatMap(corners)
    expect(Math.min(...pts.map((p) => p.x))).toBeCloseTo(-50, 6)
    expect(Math.max(...pts.map((p) => p.x))).toBeCloseTo(4050, 6)
    expect(Math.max(...pts.map((p) => p.y))).toBeCloseTo(50, 6)
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(-3050, 6)
  })

  it('leaves the door opening empty of wall, and puts a door panel in it', () => {
    const es = one()
    // door: wall 1 (CAD y = 0), x 500..1300, z 0..2100
    const inDoor = (p: { x: number; y: number; z: number }) => p.x > 500.5 && p.x < 1299.5 && p.z < 2099.5 && Math.abs(p.y) < 49.5
    const centroid = (e: DxfEntity) => {
      const c = corners(e)
      return { x: c.reduce((s, p) => s + p.x, 0) / 4, y: c.reduce((s, p) => s + p.y, 0) / 4, z: c.reduce((s, p) => s + p.z, 0) / 4 }
    }
    const walls = es.filter((e) => e.type === '3DFACE' && e.layer === 'F1-A-WALL')
    expect(walls.length).toBeGreaterThan(24)
    expect(walls.filter((e) => inDoor(centroid(e)))).toHaveLength(0)
    expect(es.filter((e) => e.layer === 'F1-A-DOOR' && inDoor(centroid(e))).length).toBeGreaterThan(0)
  })
})
