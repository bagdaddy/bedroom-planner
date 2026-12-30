import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { blankProject } from '../App'
import { createProjectStore } from '../store/projectStore'
import { clearAll, loadLastProject, saveProject } from './projectDb'
import { usePersistence } from './usePersistence'

beforeEach(async () => {
  await clearAll()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('usePersistence', () => {
  it('loads the saved plan into the store on start, without saving the blank one over it', async () => {
    const saved = { ...blankProject('p-saved'), name: 'Flat on Gedimino' }
    await saveProject(saved)
    const store = createProjectStore(blankProject('p-new'))
    const { result } = renderHook(() => usePersistence(store, 10))
    await waitFor(() => expect(result.current).toBe('saved'))
    expect(store.getState().history.present.name).toBe('Flat on Gedimino')
    expect(await loadLastProject()).toEqual({ kind: 'loaded', project: saved })
  })

  it('saves each change shortly after it', async () => {
    const store = createProjectStore(blankProject('p-new'))
    const { result } = renderHook(() => usePersistence(store, 10))
    await waitFor(() => expect(result.current).toBe('saved'))
    act(() => {
      store.getState().dispatch({ type: 'renameProject', name: 'Studio' })
    })
    expect(result.current).toBe('saving')
    await waitFor(() => expect(result.current).toBe('saved'))
    const r = await loadLastProject()
    expect(r.kind === 'loaded' && r.project.name).toBe('Studio')
  })
})
