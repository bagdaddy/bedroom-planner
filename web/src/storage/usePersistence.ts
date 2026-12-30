// Load the last project on start, then save every change shortly after it happens.
// Nothing is saved until loading has finished, so a blank start never overwrites a saved plan.
import { useEffect, useState } from 'react'
import type { StoreApi } from 'zustand'
import type { ProjectState } from '../store/projectStore'
import { loadLastProject, saveProject } from './projectDb'

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'error' | 'damaged'

export const SAVE_DELAY_MS = 300

export const SAVE_LABELS: Readonly<Record<SaveStatus, string>> = {
  loading: 'Opening…',
  saved: 'Saved on this device',
  saving: 'Saving…',
  error: "Couldn't save on this device",
  damaged: 'Your last plan could not be opened; starting a new one',
}

export function usePersistence(store: StoreApi<ProjectState>, delayMs = SAVE_DELAY_MS): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('loading')

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let unsubscribe = () => {}
    const update = (s: SaveStatus) => {
      if (!cancelled) setStatus(s)
    }
    const saveNow = () => {
      clearTimeout(timer)
      timer = undefined
      saveProject(store.getState().history.present).then(
        () => update('saved'),
        () => update('error'),
      )
    }
    const flush = () => {
      if (timer !== undefined) saveNow()
    }
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }

    loadLastProject().then(
      (r) => {
        if (cancelled) return
        if (r.kind === 'loaded') store.getState().load(r.project)
        update(r.kind === 'invalid' ? 'damaged' : 'saved')
        unsubscribe = store.subscribe((s, prev) => {
          if (s.history.present === prev.history.present) return
          update('saving')
          clearTimeout(timer)
          timer = setTimeout(saveNow, delayMs)
        })
        window.addEventListener('pagehide', flush)
        document.addEventListener('visibilitychange', onHidden)
      },
      () => update('error'),
    )

    return () => {
      cancelled = true
      flush()
      unsubscribe()
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [store, delayMs])

  return status
}
