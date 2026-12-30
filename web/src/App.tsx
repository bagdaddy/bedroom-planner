import { useState } from 'react'
import type { Project } from '@designi/shared'
import { createProjectStore } from './store/projectStore'
import { Editor } from './editor/Editor'
import { Header } from './ui/Header'

export function blankProject(): Project {
  return {
    id: 'p-local',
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
        anchorCornerIds: [],
      },
    ],
  }
}

export function App() {
  const [store] = useState(() => createProjectStore(blankProject()))
  const [floorId] = useState('f-1')
  return (
    <div className="app">
      <Header store={store} step="draw" />
      <Editor store={store} floorId={floorId} />
    </div>
  )
}
