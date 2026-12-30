// The LiDAR rule (brief: a typed value more than 50 mm from a scanned length needs a second look)
// at hook level, since scans cannot be imported from the UI yet.
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { dim, solveFloor, type Command, type Floor, type Project } from '@designi/shared'
import { useMeasureSession } from './useMeasureSession'

function scannedRoom(): Project {
  const d = (v: number) => dim(v, 'lidar')
  const c = (id: string, x: number, y: number) => ({ id, x, y, angle: d(90) })
  const w = (id: string, from: string, to: string, len: number, furniture = false) => ({ id, from, to, length: d(len), thickness: d(100), carriesFurniture: furniture, openings: [] })
  const floor: Floor = {
    id: 'f1', name: 'F', elevation: 0, wallHeight: 2700, slabThickness: 200, referencePoint: { x: 0, y: 0 }, roomHeights: {}, measurements: [], anchorCornerIds: [], recheck: [],
    corners: [c('c1', 0, 0), c('c2', 4000, 0), c('c3', 4000, 3000), c('c4', 0, 3000)],
    walls: [w('w1', 'c1', 'c2', 4000, true), w('w2', 'c2', 'c3', 3000), w('w3', 'c3', 'c4', 4000), w('w4', 'c4', 'c1', 3000)],
  }
  const s = solveFloor(floor)
  if (!s.ok) throw new Error('fixture')
  return { id: 'p', name: 'x', startedFrom: 'lidar', floors: [s.floor] }
}

describe('useMeasureSession', () => {
  it('a typed value more than 50 mm from the scan asks for a second look before it is used', () => {
    const project = scannedRoom()
    const sent: Command[] = []
    const dispatch = (c: Command) => {
      sent.push(c)
      return { ok: true as const }
    }
    const { result } = renderHook(() => useMeasureSession({ project, floor: project.floors[0]!, dispatch, enabled: true }))
    const q = result.current.question
    expect(q?.kind).toBe('wall')
    const scanned = q?.kind === 'wall' ? project.floors[0]!.walls.find((w) => w.id === q.wallId)!.length.value : 0
    act(() => result.current.setText(String(Math.round(scanned + 80))))
    act(() => result.current.confirm())
    expect(result.current.pending).toEqual({ kind: 'lidar', differenceMm: expect.closeTo(80, 0) })
    expect(sent).toHaveLength(0)
    act(() => result.current.confirm(true))
    expect(sent).toHaveLength(1)
  })

  it('within 50 mm of the scan the value is used straight away', () => {
    const project = scannedRoom()
    const sent: Command[] = []
    const { result } = renderHook(() => useMeasureSession({ project, floor: project.floors[0]!, dispatch: (c) => (sent.push(c), { ok: true }), enabled: true }))
    const q = result.current.question
    const scanned = q?.kind === 'wall' ? project.floors[0]!.walls.find((w) => w.id === q.wallId)!.length.value : 0
    act(() => result.current.setText(String(Math.round(scanned + 30))))
    act(() => result.current.confirm())
    expect(result.current.pending).toBeNull()
    expect(sent).toHaveLength(1)
  })
})
