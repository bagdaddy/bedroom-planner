// W1-8: projects are kept on the device in IndexedDB and come back exactly.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyCommand, type Project } from '@designi/shared'
import { blankProject } from '../App'
import { clearAll, loadLastProject, saveProject, putRaw } from './projectDb'

function drawn(): Project {
  let p = blankProject()
  const cmds = [
    { type: 'addCorner', floorId: 'f-1', corner: { id: 'c1', x: 0, y: 0 } },
    { type: 'addCorner', floorId: 'f-1', corner: { id: 'c2', x: 4000, y: 0 } },
    { type: 'addWall', floorId: 'f-1', wall: { id: 'w1', from: 'c1', to: 'c2' } },
    { type: 'setLength', wallId: 'w1', value: 4120, source: 'typed' },
  ] as const
  for (const c of cmds) {
    const r = applyCommand(p, c)
    if (!r.ok) throw new Error(r.error)
    p = r.project
  }
  return p
}

beforeEach(async () => {
  await clearAll()
})

describe('projectDb', () => {
  it('an empty device has no project', async () => {
    expect(await loadLastProject()).toEqual({ kind: 'none' })
  })

  it('a saved project loads back exactly, the last saved one first', async () => {
    const p = drawn()
    await saveProject(blankProject())
    await saveProject(p)
    expect(await loadLastProject()).toEqual({ kind: 'loaded', project: p })
  })

  it('a damaged record is refused, not loaded', async () => {
    await putRaw({ id: 'p-local', floors: 'nope' })
    const r = await loadLastProject()
    expect(r.kind).toBe('invalid')
  })
})
