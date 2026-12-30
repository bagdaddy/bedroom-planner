// Export of a verified plan: one IFC for the whole building, one 2D DXF plan per floor.
import { useState } from 'react'
import { dxf3d, dxfPlan, fileStem, ifcFile, type Project } from '@designi/shared'
import { download } from './download'

export function ExportButtons({ project }: { project: Project }) {
  const [error, setError] = useState<string | null>(null)
  const save = (name: string, make: () => string) => {
    try {
      download(name, make())
      setError(null)
    } catch (e) {
      setError(`Could not export ${name}: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }
  const floors = [...project.floors].filter((f) => f.walls.length > 0).sort((a, b) => a.elevation - b.elevation)
  return (
    <div className="stack" data-testid="exports">
      <button type="button" className="btn-primary" onClick={() => save(`${fileStem(project.name)}.ifc`, () => ifcFile(project, { fileName: `${fileStem(project.name)}.ifc` }))}>
        Download IFC (Revit)
      </button>
      {floors.map((f) => (
        <button key={f.id} type="button" className="btn-secondary" onClick={() => save(`${fileStem(project.name, f.name)}.dxf`, () => dxfPlan(project, f.id))}>
          Download DXF plan: {f.name}
        </button>
      ))}
      <button type="button" className="btn-secondary" onClick={() => save(`${fileStem(project.name)}-3d.dxf`, () => dxf3d(project))}>
        Download DXF 3D (all floors)
      </button>
      <p className="muted small">Millimetres. In AutoCAD, measure walls on the A-WALL-CNTR layer: centrelines equal the measured lengths.</p>
      {error && <p role="alert" className="notice notice-warn">{error}</p>}
    </div>
  )
}
