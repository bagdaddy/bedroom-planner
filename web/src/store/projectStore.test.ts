import { describe, expect, it } from 'vitest'
import { createProjectStore } from './projectStore'
import type { Project } from '@designi/shared'

const empty: Project = {
  id: 'p1',
  name: 'Test',
  startedFrom: 'sketch',
  floors: [
    {
      id: 'f1',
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

describe('project store', () => {
  it('changes the project only through commands, with undo and redo', () => {
    const store = createProjectStore(empty)
    expect(store.getState().dispatch({ type: 'renameProject', name: 'Flat' })).toEqual({ ok: true })
    expect(store.getState().history.present.name).toBe('Flat')
    expect(store.getState().previous?.name).toBe('Test')
    store.getState().undo()
    expect(store.getState().history.present.name).toBe('Test')
    store.getState().redo()
    expect(store.getState().history.present.name).toBe('Flat')
  })

  it('keeps the project and reports the error when a command fails', () => {
    const store = createProjectStore(empty)
    const r = store.getState().dispatch({ type: 'deleteWall', wallId: 'nope' })
    expect(r.ok).toBe(false)
    expect(store.getState().lastError).toMatch(/nope/)
    expect(store.getState().history.present).toEqual(empty)
  })

  it('exposes a frozen project', () => {
    const store = createProjectStore(empty)
    expect(Object.isFrozen(store.getState().history.present)).toBe(true)
  })
})
