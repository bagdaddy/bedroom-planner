// The project store. It holds the history and exposes only dispatch/undo/redo, so the model
// changes through shared commands and nothing else.
import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  canRedo,
  canUndo,
  createHistory,
  execute,
  redo,
  undo,
  type Command,
  type History,
  type Project,
} from '@designi/shared'

export type DispatchResult = { ok: true } | { ok: false; error: string }

export type ProjectState = {
  readonly history: History
  readonly lastError: string | null
  /** The project as it was before the last change, for the brief "previous outline" ghost. */
  readonly previous: Project | null
  dispatch: (command: Command) => DispatchResult
  undo: () => void
  redo: () => void
  /** Replace the whole project, e.g. after loading from storage. Clears history. */
  load: (project: Project) => void
}

export function createProjectStore(initial: Project): StoreApi<ProjectState> {
  return createStore<ProjectState>()((set, get) => ({
    history: createHistory(initial),
    lastError: null,
    previous: null,
    dispatch: (command) => {
      const before = get().history.present
      const r = execute(get().history, command)
      if (!r.ok) {
        set({ lastError: r.error })
        return { ok: false, error: r.error }
      }
      set({ history: r.history, lastError: null, previous: r.history.present === before ? get().previous : before })
      return { ok: true }
    },
    undo: () => {
      const h = get().history
      if (canUndo(h)) set({ history: undo(h), previous: h.present, lastError: null })
    },
    redo: () => {
      const h = get().history
      if (canRedo(h)) set({ history: redo(h), previous: h.present, lastError: null })
    },
    load: (project) => set({ history: createHistory(project), previous: null, lastError: null }),
  }))
}

export function useProject<T>(store: StoreApi<ProjectState>, selector: (s: ProjectState) => T): T {
  return useStore(store, selector)
}
