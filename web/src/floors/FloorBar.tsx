// Which floor is being edited, and adding one on top.
import type { Command, Project } from '@designi/shared'
import type { DispatchResult } from '../store/projectStore'
import { newId } from '../editor/ids'
import { byElevation, nextFloor } from './floorOrder'

type Props = { project: Project; floorId: string; onFloor: (id: string) => void; dispatch: (c: Command) => DispatchResult }

export function FloorBar({ project, floorId, onFloor, dispatch }: Props) {
  const add = () => {
    const floor = nextFloor(project, newId('f'))
    const top = byElevation(project).at(-1)!
    // start the new floor lined up with the one below: same reference point
    const r = dispatch({
      type: 'batch',
      label: 'Add floor',
      commands: [{ type: 'addFloor', floor }, { type: 'setReferencePoint', floorId: floor.id, x: top.referencePoint.x, y: top.referencePoint.y }],
    })
    if (r.ok) onFloor(floor.id)
  }
  return (
    <nav className="floor-bar" aria-label="Floors">
      {byElevation(project).reverse().map((f) => (
        <button key={f.id} type="button" className="floor-tab" aria-pressed={f.id === floorId} onClick={() => onFloor(f.id)}>
          {f.name}
        </button>
      ))}
      <button type="button" className="floor-tab floor-add" onClick={add}>+ Add floor</button>
    </nav>
  )
}
