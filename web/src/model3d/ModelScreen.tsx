// The "3D and export" step: the 3D view, and the exports, which stay locked until verified.
import { lazy, Suspense } from 'react'
import type { Project } from '@designi/shared'

const ModelView = lazy(() => import('./ModelView').then((m) => ({ default: m.ModelView })))

type Props = { project: Project; verified: boolean; exports?: React.ReactNode }

export function ModelScreen({ project, verified, exports }: Props) {
  const walls = project.floors.reduce((n, f) => n + f.walls.length, 0)
  return (
    <div className="editor">
      <div className="editor-canvas">
        {walls === 0 ? (
          <p className="placeholder muted">Draw some walls first; they show here in 3D.</p>
        ) : (
          <Suspense fallback={<p className="placeholder muted">Loading the 3D view…</p>}>
            <ModelView project={project} />
          </Suspense>
        )}
      </div>
      <aside className="side">
        <div className="card stack">
          <h1 className="side-title">3D and export</h1>
          <p className="muted">Drag to turn the model, scroll or pinch to zoom. Edits in Draw and Measure show here straight away.</p>
          <section className="stack" aria-label="Export">
            <h2 className="eyebrow">Export</h2>
            {verified ? exports : (
              <p className="notice notice-warn" data-testid="export-locked"><strong>Export is locked.</strong> Measure until every floor is verified.</p>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
