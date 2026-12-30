// Right-hand panel: plan summary and the selected item.
import type { Command, Floor, Project } from '@designi/shared'
import { deriveRooms } from '@designi/shared'
import { findSelected } from './selection'
import { OpeningFields } from './OpeningFields'
import { FloorFields } from '../floors/FloorFields'
import { RoomFields } from '../floors/RoomFields'
import type { DispatchResult } from '../store/projectStore'

type Props = {
  project: Project
  floor: Floor
  selectedId: string | null
  onDelete: () => void
  onFloorDeleted: () => void
  dispatch: (c: Command) => DispatchResult
}

const mm = (v: number) => `${Math.round(v).toLocaleString('lt-LT')} mm`

export function SelectionPanel({ project, floor, selectedId, onDelete, onFloorDeleted, dispatch }: Props) {
  const rooms = deriveRooms(floor)
  const doors = floor.walls.reduce((n, w) => n + w.openings.filter((o) => o.kind === 'door').length, 0)
  const selected = selectedId ? findSelected(project, selectedId) : null
  return (
    <aside className="side">
      <div className="card">
        <section className="stack">
          <h1 className="side-title">Draw the layout</h1>
          <p className="muted">Rough is fine. Only the layout has to be right. Sizes come next, one wall at a time.</p>
          <div className="stats">
            <div className="stat" style={{ background: 'var(--room-1)' }}><strong data-testid="wall-count">{floor.walls.length}</strong><span>walls</span></div>
            <div className="stat" style={{ background: 'var(--room-2)' }}><strong data-testid="room-count">{rooms.length}</strong><span>rooms</span></div>
            <div className="stat" style={{ background: 'var(--room-3)' }}><strong>{doors}</strong><span>doors</span></div>
          </div>
        </section>
        {selected && (
          <section className="stack" aria-label="Selection">
            <h2 className="eyebrow">Selected {selected.kind}</h2>
            <div className="selected-box">
              {selected.kind === 'wall' && <span className="mono">{mm(selected.wall.length.value)}</span>}
              {selected.kind === 'corner' && <span className="mono">{Math.round(selected.corner.angle.value)}°</span>}
              {selected.kind === 'opening' && <span className="mono">{selected.opening.kind}, {mm(selected.opening.width.value)}</span>}
              {selected.kind === 'room' && <span className="mono">{selected.room.wallIds.length} walls</span>}
              {selected.kind !== 'room' && <button type="button" className="btn-secondary" onClick={onDelete}>Delete</button>}
            </div>
            {selected.kind === 'opening' && <OpeningFields opening={selected.opening} wall={selected.wall} dispatch={dispatch} />}
            {selected.kind === 'room' && <RoomFields floor={floor} room={selected.room} dispatch={dispatch} />}
            {selected.kind === 'wall' && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={selected.wall.carriesFurniture}
                  onChange={(e) => dispatch({ type: 'setCarriesFurniture', wallId: selected.wall.id, value: e.target.checked })}
                />
                <span>Furniture goes against this wall. It must be measured, not inferred.</span>
              </label>
            )}
            {selected.kind === 'corner' && (
              <button type="button" className="btn-secondary" onClick={() => dispatch({ type: 'setReferencePoint', floorId: floor.id, x: selected.corner.x, y: selected.corner.y })}>
                Use as reference point
              </button>
            )}
          </section>
        )}
        {!selected && <FloorFields key={floor.id} project={project} floor={floor} dispatch={dispatch} onDeleted={onFloorDeleted} />}
      </div>
    </aside>
  )
}
