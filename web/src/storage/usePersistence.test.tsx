import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { blankProject } from '../App'
import { createProjectStore } from '../store/projectStore'
import { clearAll, loadLastProject, saveProject } from './projectDb'
import { usePersistence } from './usePersistence'

beforeEach(async () => {
  await clearAll()
  localStorage.clear()
})

describe('usePersistence', () => {
  it('loads the saved plan into the store on start, without saving the blank one over it', async () => {
    const saved = { ...blankProject('p-saved'), name: 'Flat on Gedimino' }
    await saveProject(saved, null)
    const store = createProjectStore(blankProject('p-new'))
    const { result } = renderHook(() => usePersistence(store, 10))
    await waitFor(() => expect(result.current).toBe('saved'))
    expect(store.getState().history.present.name).toBe('Flat on Gedimino')
    expect(await loadLastProject()).toEqual({ kind: 'loaded', project: saved, rev: 1 })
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

  it('a change made just before the page closes comes back on the next start', async () => {
    const store = createProjectStore(blankProject('p-new'))
    const first = renderHook(() => usePersistence(store, 60_000))
    await waitFor(() => expect(first.result.current).toBe('saved'))
    act(() => {
      store.getState().dispatch({ type: 'renameProject', name: 'Just typed' })
    })
    // the page goes before the delayed save; only the synchronous copy is sure to land
    window.dispatchEvent(new Event('pagehide'))
    first.unmount()
    await clearAll() // as if the IndexedDB write never committed

    const next = createProjectStore(blankProject('p-other'))
    const second = renderHook(() => usePersistence(next, 10))
    await waitFor(() => expect(second.result.current).toBe('saved'))
    expect(next.getState().history.present.name).toBe('Just typed')
    const r = await loadLastProject()
    expect(r.kind === 'loaded' && r.project.name).toBe('Just typed')
  })

  it('when another tab saved in between, this tab says so and does not overwrite it', async () => {
    await saveProject(blankProject('p-shared'), null)
    const a = createProjectStore(blankProject('x'))
    const b = createProjectStore(blankProject('y'))
    const tabA = renderHook(() => usePersistence(a, 10))
    const tabB = renderHook(() => usePersistence(b, 10))
    await waitFor(() => expect(tabA.result.current).toBe('saved'))
    await waitFor(() => expect(tabB.result.current).toBe('saved'))
    act(() => {
      a.getState().dispatch({ type: 'renameProject', name: 'From A' })
    })
    await waitFor(() => expect(tabA.result.current).toBe('saved'))
    act(() => {
      b.getState().dispatch({ type: 'renameProject', name: 'From B' })
    })
    await waitFor(() => expect(tabB.result.current).toBe('conflict'))
    const r = await loadLastProject()
    expect(r.kind === 'loaded' && r.project.name).toBe('From A')
  })

  it('one tab hidden then closed (two flushes back to back) never reports a conflict with itself', async () => {
    const store = createProjectStore(blankProject('p-one'))
    const { result } = renderHook(() => usePersistence(store, 60_000))
    await waitFor(() => expect(result.current).toBe('saved'))
    act(() => {
      store.getState().dispatch({ type: 'renameProject', name: 'Before leaving' })
    })
    // browsers fire visibilitychange (hidden) and pagehide together on close or back/forward
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))
    await waitFor(() => expect(result.current).toBe('saved'))
    act(() => {
      store.getState().dispatch({ type: 'renameProject', name: 'After coming back' })
    })
    window.dispatchEvent(new Event('pagehide'))
    await waitFor(() => expect(result.current).toBe('saved'))
    const r = await loadLastProject()
    expect(r.kind === 'loaded' && r.project.name).toBe('After coming back')
  })
})
