// Writes the fixed test plans' exports to fixtures/exports/<plan>/ (W2-6): the plan as JSON, one
// IFC, one 2D DXF per floor, and expected.json with the numbers scripts/check-exports.py checks.
// `--check` regenerates in memory and fails if the committed files are stale.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { EXPORT_PLANS } from '../shared/src/test-fixtures/exportPlans'
import { deriveRooms, dxf3d, dxfPlan, fileStem, ifcFile, startFromWallStart, wallFaces, wallHeights, type Floor, type Project } from '../shared/src/index'

const OUT = join(import.meta.dirname, '..', 'fixtures', 'exports')
const STAMP = '2026-01-01T00:00:00'

function shoelace(pts: { x: number; y: number }[]): number {
  return Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y, 0)) / 2
}

/** Wall volume after its openings are cut: footprint × height minus each hole through the wall. */
function wallVolumes(floor: Floor) {
  const heights = wallHeights(floor)
  const faces = new Map(wallFaces(floor).map((f) => [f.wallId, f]))
  return floor.walls.map((w, i) => {
    const f = faces.get(w.id)!
    const h = heights.get(w.id)!
    const footprint = shoelace([f.left[0], f.left[1], f.to, f.right[1], f.right[0], f.from])
    const holes = w.openings.reduce((s, o) => s + o.width.value * w.thickness.value * (Math.min(o.head, h) - Math.max(o.kind === 'window' ? o.sill : 0, 0)), 0)
    return { name: `Wall ${i + 1}`, length: w.length.value, height: h, volume: footprint * h - holes, openings: w.openings.map((o) => ({ kind: o.kind, start: startFromWallStart(w, o), width: o.width.value })) }
  })
}

function files(key: string, project: Project): Record<string, string> {
  const out: Record<string, string> = { 'plan.json': `${JSON.stringify(project, null, 2)}\n` }
  out[`${key}.ifc`] = ifcFile(project, { timestamp: STAMP, fileName: `${key}.ifc` })
  const floors = [...project.floors].sort((a, b) => a.elevation - b.elevation)
  const expected = {
    project: project.name,
    storeys: floors.map((f) => ({ name: f.name, elevation: f.elevation, walls: wallVolumes(f), spaces: deriveRooms(f).length })),
    dxf: floors.map((f) => ({ file: `${fileStem(key, f.name)}.dxf`, floor: f.name, wallLengths: f.walls.map((w) => w.length.value) })),
    dxf3d: { file: `${key}-3d.dxf`, maxHalfThickness: Math.max(...floors.flatMap((f) => f.walls.map((w) => w.thickness.value / 2))) },
  }
  out[`${key}-3d.dxf`] = dxf3d(project)
  for (const f of floors) out[`${fileStem(key, f.name)}.dxf`] = dxfPlan(project, f.id)
  out['expected.json'] = `${JSON.stringify(expected, null, 2)}\n`
  return out
}

const check = process.argv.includes('--check')
const stale: string[] = []
for (const [key, make] of Object.entries(EXPORT_PLANS)) {
  const dir = join(OUT, key)
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(files(key, make()))) {
    const path = join(dir, name)
    if (!check) writeFileSync(path, text)
    else if (!existsSync(path) || readFileSync(path, 'utf8') !== text) stale.push(path)
  }
}
if (stale.length > 0) {
  process.stderr.write(`Stale export fixtures (run pnpm export:fixtures):\n${stale.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write(check ? 'export fixtures up to date\n' : `wrote ${OUT}\n`)
