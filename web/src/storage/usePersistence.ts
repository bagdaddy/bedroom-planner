// Load the last project on start, then save every change shortly after it happens.
// - Nothing is saved until loading has finished, so a blank start never overwrites a saved plan.
// - A save lands only on the revision this tab last saw; if another tab saved since, saving stops
//   and the tab says so instead of overwriting.
// - If the page closes with a save pending, a copy goes to localStorage and is recovered next time.
import { useEffect, useState } from 'react'
import type { StoreApi } from 'zustand'
import type { Project } from '@designi/shared'
import type { ProjectState } from '../store/projectStore'
import { loadLastProject, saveProject } from './projectDb'
import { takeUnsaved, writeUnsaved } from './unsaved'

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'error' | 'damaged' | 'conflict'

export const SAVE_DELAY_MS = 300

export const SAVE_LABELS: Readonly<Record<SaveStatus, string>> = {
  loading: 'Opening…',
  saved: 'Saved on this device',
  saving: 'Saving…',
  error: "Couldn't save on this device",
  damaged: 'Your last plan could not be opened; starting a new one',
  conflict: 'Changed in another tab: reload to see the latest. Changes here are not saved.',
}

type Start = { project: Project | null; rev: number | null; status: SaveStatus; dirty: boolean }

/** What to start from: the stored plan, or a copy left by a page that closed mid-save on top of it. */
async function start(): Promise<Start> {
  const r = await loadLastProject()
  const stored: Start = r.kind === 'loaded'
    ? { project: r.project, rev: r.rev, status: 'saved', dirty: false }
    : { project: null, rev: null, status: r.kind === 'invalid' ? 'damaged' : 'saved', dirty: false }
  const unsaved = takeUnsaved()
  if (!unsaved) return stored
  const sameBase = r.kind === 'loaded' ? unsaved.baseRev === r.rev && unsaved.project.id === r.project.id : unsaved.baseRev === null
  // a copy made on top of an older revision would overwrite another tab's later save: drop it
  return sameBase ? { project: unsaved.project, rev: unsaved.baseRev, status: 'saving', dirty: true } : stored
}

export function usePersistence(store: StoreApi<ProjectState>, delayMs = SAVE_DELAY_MS): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('loading')

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let rev: number | null = null
    let dirty = false
    let stopped = false
    let unsubscribe = () => {}
    const update = (s: SaveStatus) => {
      if (!cancelled) setStatus(s)
    }

    // one save at a time: a second one started on the same revision would be refused as a conflict
    let saving = false
    let again = false
    const saveNow = () => {
      clearTimeout(timer)
      timer = undefined
      if (stopped) return
      if (saving) {
        again = true
        return
      }
      saving = true
      const project = store.getState().history.present
      saveProject(project, rev).then(
        (r) => {
          saving = false
          if (r.kind === 'conflict') {
            stopped = true
            update('conflict')
            return
          }
          rev = r.rev
          // a change made while this save ran keeps the tab dirty
          dirty = store.getState().history.present !== project
          if (again || dirty) {
            again = false
            if (dirty) saveNow()
            else update('saved')
            return
          }
          update('saved')
        },
        () => {
          saving = false
          update('error')
        },
      )
    }
    const onHidden = () => {
      if (!dirty || stopped) return
      writeUnsaved(store.getState().history.present, rev)
      saveNow()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHidden()
    }

    start().then(
      (s) => {
        if (cancelled) return
        if (s.project) store.getState().load(s.project)
        rev = s.rev
        update(s.status)
        unsubscribe = store.subscribe((next, prev) => {
          if (next.history.present === prev.history.present || stopped) return
          dirty = true
          update('saving')
          clearTimeout(timer)
          timer = setTimeout(saveNow, delayMs)
        })
        window.addEventListener('pagehide', onHidden)
        document.addEventListener('visibilitychange', onVisibility)
        if (s.dirty) {
          dirty = true
          saveNow()
        }
      },
      () => update('error'),
    )

    return () => {
      cancelled = true
      if (timer !== undefined) saveNow()
      unsubscribe()
      window.removeEventListener('pagehide', onHidden)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [store, delayMs])

  return status
}
