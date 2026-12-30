import { useMemo, useState } from 'react'
import { isVerified, type Project } from '@designi/shared'
import { createProjectStore, useProject } from './store/projectStore'
import { Editor } from './editor/Editor'
import { Header, type Step } from './ui/Header'
import { newId } from './editor/ids'
import { SAVE_LABELS, usePersistence } from './storage/usePersistence'
import { FloorBar } from './floors/FloorBar'

export function blankProject(id = 'p-local'): Project {
  return {
    id,
    name: 'New plan',
    startedFrom: 'sketch',
    floors: [
      {
        id: 'f-1',
        name: 'Floor 1',
        elevation: 0,
        wallHeight: 2700,
        slabThickness: 200,
        referencePoint: { x: 0, y: 0 },
        corners: [],
        walls: [],
        roomHeights: {},
        measurements: [],
        anchorCornerIds: [], recheck: [],
      },
    ],
  }
}

export function App() {
  // a fresh id per new plan: a damaged saved plan is never overwritten
  const [store] = useState(() => createProjectStore(blankProject(newId('p'))))
  const saveStatus = usePersistence(store)
  const project = useProject(store, (s) => s.history.present)
  const dispatch = useProject(store, (s) => s.dispatch)
  const [chosenFloorId, setFloorId] = useState('f-1')
  // a loaded plan, an undo or a deleted floor can leave the chosen id behind: fall back to the first
  const floorId = project.floors.some((f) => f.id === chosenFloorId) ? chosenFloorId : project.floors[0]!.id
  const [step, setStep] = useState<Step>('draw')
  // export needs every floor verified
  const verified = useMemo(() => project.floors.some((f) => f.walls.length > 0) && project.floors.every((f) => f.walls.length === 0 || isVerified(f)), [project.floors])
  return (
    <div className="app">
      <Header store={store} step={step} onStep={setStep} locked={verified ? [] : ['model']} saveStatus={SAVE_LABELS[saveStatus]} />
      {step === 'model' && verified
        ? <ModelPlaceholder />
        : (
          <>
            <FloorBar project={project} floorId={floorId} onFloor={setFloorId} dispatch={dispatch} />
            <Editor key={floorId} store={store} floorId={floorId} mode={step === 'measure' ? 'measure' : 'draw'} onExport={() => setStep('model')} onFloorDeleted={() => setFloorId(project.floors.find((f) => f.id !== floorId)!.id)} />
          </>
        )}
    </div>
  )
}

/** Phase 2 brings the 3D view and IFC/DXF export; Phase 1 only unlocks the step. */
function ModelPlaceholder() {
  return (
    <main className="placeholder">
      <div className="card stack">
        <h1 className="side-title">The plan is verified</h1>
        <p className="muted">The 3D view and IFC and DXF export come in the next phase.</p>
      </div>
    </main>
  )
}
