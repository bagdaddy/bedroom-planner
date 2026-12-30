// Projects on this device, in IndexedDB. Whatever comes back is validated before use.
import { validateProject, type Project } from '@designi/shared'

const DB_NAME = 'designi'
const DB_VERSION = 1
const PROJECTS = 'projects'
const META = 'meta'
const LAST_KEY = 'lastProjectId'

export type LoadResult = { kind: 'none' } | { kind: 'loaded'; project: Project } | { kind: 'invalid'; reason: string }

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

async function write(record: unknown, id: string): Promise<void> {
  const db = await open()
  try {
    const tx = db.transaction([PROJECTS, META], 'readwrite')
    tx.objectStore(PROJECTS).put(record)
    tx.objectStore(META).put(id, LAST_KEY)
    await done(tx)
  } finally {
    db.close()
  }
}

export function saveProject(project: Project): Promise<void> {
  return write(project, project.id)
}

/** Test hook: store an arbitrary record as the last project. */
export function putRaw(record: { id: string } & Record<string, unknown>): Promise<void> {
  return write(record, record.id)
}

export async function loadLastProject(): Promise<LoadResult> {
  const db = await open()
  try {
    const tx = db.transaction([PROJECTS, META], 'readonly')
    const id = await request(tx.objectStore(META).get(LAST_KEY))
    if (typeof id !== 'string') return { kind: 'none' }
    const raw: unknown = await request(tx.objectStore(PROJECTS).get(id))
    if (raw === undefined) return { kind: 'none' }
    const v = validateProject(raw)
    return v.ok ? { kind: 'loaded', project: v.project } : { kind: 'invalid', reason: v.issues.map((i) => i.message).join('; ') }
  } finally {
    db.close()
  }
}

export async function clearAll(): Promise<void> {
  const db = await open()
  try {
    const tx = db.transaction([PROJECTS, META], 'readwrite')
    tx.objectStore(PROJECTS).clear()
    tx.objectStore(META).clear()
    await done(tx)
  } finally {
    db.close()
  }
}
