// A last-moment copy for when the page closes with a save still pending: IndexedDB is async and
// may not finish before the page goes, localStorage writes at once. Picked up on the next start.
import { validateProject, type Project } from '@designi/shared'

const KEY = 'designi:unsaved'

export type Unsaved = { project: Project; baseRev: number | null }

/** False when storage is full or blocked; the IndexedDB save under way is then all that is left. */
export function writeUnsaved(project: Project, baseRev: number | null): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ project, baseRev }))
    return true
  } catch {
    return false
  }
}

export function takeUnsaved(): Unsaved | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(KEY)
    localStorage.removeItem(KEY)
  } catch {
    return null
  }
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as { project?: unknown; baseRev?: unknown }
    const v = validateProject(parsed.project)
    const baseRev = typeof parsed.baseRev === 'number' ? parsed.baseRev : null
    return v.ok ? { project: v.project, baseRev } : null
  } catch {
    return null
  }
}
