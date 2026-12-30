// The current floor: name, elevation, heights, and lining it up with the floor below.
import { useState } from 'react'
import type { Command, Floor, Project } from '@designi/shared'
import type { DispatchResult } from '../store/projectStore'
import { NumberField } from '../ui/NumberField'
import { floorBelow } from './floorOrder'

type Props = { project: Project; floor: Floor; dispatch: (c: Command) => DispatchResult; onDeleted: () => void }

export function FloorFields({ project, floor, dispatch, onDeleted }: Props) {
  const below = floorBelow(project, floor.id)
  const [name, setName] = useState(floor.name)
  const [shownName, setShownName] = useState(floor.name)
  if (shownName !== floor.name) {
    setShownName(floor.name)
    setName(floor.name)
  }
  const commitName = () => {
    if (name.trim() === floor.name) return
    if (!dispatch({ type: 'setFloor', floorId: floor.id, patch: { name } }).ok) setName(floor.name)
  }
  return (
    <section className="stack" aria-label="Floor">
      <h2 className="eyebrow">This floor</h2>
      <label className="field">
        <span>Name</span>
        <span className="field-input">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </span>
      </label>
      <NumberField label="Elevation" value={floor.elevation} onCommit={(v) => dispatch({ type: 'setFloor', floorId: floor.id, patch: { elevation: v } }).ok} />
      <NumberField label="Wall height" value={floor.wallHeight} onCommit={(v) => dispatch({ type: 'setWallHeight', floorId: floor.id, value: v }).ok} />
      <NumberField label="Slab thickness" value={floor.slabThickness} onCommit={(v) => dispatch({ type: 'setFloor', floorId: floor.id, patch: { slabThickness: v } }).ok} />
      <p className="muted small" data-testid="reference-point">
        {floor.referencePoint
          ? <>Reference point <span className="mono">{Math.round(floor.referencePoint.x)}, {Math.round(floor.referencePoint.y)}</span>. Select another corner to move it.</>
          : 'No reference point yet. Select a corner that is in the same place on every floor (a stairwell corner works well) and use it as the reference point.'}
      </p>
      {below && (
        <>
          <button
            type="button"
            className="btn-secondary"
            disabled={!floor.referencePoint || !below.referencePoint}
            onClick={() => dispatch({ type: 'alignFloor', floorId: floor.id, toFloorId: below.id })}
          >
            Line up with {below.name} at the reference point
          </button>
          {!below.referencePoint && <p className="muted small" data-testid="align-hint">Set the reference point on {below.name} first, at the same corner.</p>}
        </>
      )}
      {project.floors.length > 1 && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            if (dispatch({ type: 'deleteFloor', floorId: floor.id }).ok) onDeleted()
          }}
        >
          Delete this floor
        </button>
      )}
    </section>
  )
}
