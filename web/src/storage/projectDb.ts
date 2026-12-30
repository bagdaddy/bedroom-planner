// Projects on this device, in IndexedDB. Each record carries a revision; a save only lands on the
// revision the tab last saw, so two tabs never silently overwrite each other. Whatever comes back
// is validated before use.
import { validateProject, type Project } from '@designi/shared'

const DB_NAME = 'designi'
const DB_VERSION = 1
const PROJECTS = 'projects'
const META = 'meta'
const LAST_KEY = 'lastProjectId'

type StoredRecord = { id: string; rev: number; project: unknown }

export type LoadResult =
  | { kind: 'none' }
  | { kind: 'loaded'; project: Project; rev: number }
  | { kind: 'invalid'; reason: string }

export type SaveResult = { kind: 'saved'; rev: number } | { kind: 'conflict' }

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'))
  })
}

function open(): Promise<IDBDatabase> {
  const r = indexedDB.open(DB_NAME, DB_VERSION)
  r.onupgradeneeded = () => {
    const db = r.result
    if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' })
    if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
  }
  return request(r)
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

async function withDb<T>(f: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await open()
  try {
    return await f(db)
  } finally {
    db.close()
  }
}

/** The stored revision of a record; records written before revisions existed count as 0. */
function revOf(raw: unknown): number {
  return typeof raw === 'object' && raw !== null && typeof (raw as { rev?: unknown }).rev === 'number' ? (raw as { rev: number }).rev : 0
}

function projectOf(raw: unknown): unknown {
  return typeof raw === 'object' && raw !== null && 'project' in raw ? (raw as StoredRecord).project : raw
}

/**
 * Save on top of `baseRev`, the revision this tab loaded or last saved (null for a project new to
 * the device). If the stored revision has moved on, another tab saved: nothing is written.
 */
export function saveProject(project: Project, baseRev: number | null): Promise<SaveResult> {
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], 'readwrite')
    const store = tx.objectStore(PROJECTS)
    const existing: unknown = await request(store.get(project.id))
    const stored = existing === undefined ? null : revOf(existing)
    if (stored !== baseRev) {
      tx.abort()
      return { kind: 'conflict' as const }
    }
    const rev = (stored ?? 0) + 1
    const record: StoredRecord = { id: project.id, rev, project }
    store.put(record)
    tx.objectStore(META).put(project.id, LAST_KEY)
    await done(tx)
    return { kind: 'saved' as const, rev }
  })
}

/** Test hook: store an arbitrary record as the last project. */
export function putRaw(record: { id: string } & Record<string, unknown>): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], 'readwrite')
    tx.objectStore(PROJECTS).put(record)
    tx.objectStore(META).put(record.id, LAST_KEY)
    await done(tx)
  })
}

export function loadLastProject(): Promise<LoadResult> {
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], 'readonly')
    const id = await request(tx.objectStore(META).get(LAST_KEY))
    if (typeof id !== 'string') return { kind: 'none' as const }
    const raw: unknown = await request(tx.objectStore(PROJECTS).get(id))
    if (raw === undefined) return { kind: 'none' as const }
    const v = validateProject(projectOf(raw))
    return v.ok
      ? { kind: 'loaded' as const, project: v.project, rev: revOf(raw) }
      : { kind: 'invalid' as const, reason: v.issues.map((i) => i.message).join('; ') }
  })
}

export function clearAll(): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], 'readwrite')
    tx.objectStore(PROJECTS).clear()
    tx.objectStore(META).clear()
    await done(tx)
  })
}
