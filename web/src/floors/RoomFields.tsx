// A selected room: its area and its own height (W2-2).
import type { Command, Floor, Room } from '@designi/shared'
import { roomHeight } from '@designi/shared'
import type { DispatchResult } from '../store/projectStore'
import { NumberField } from '../ui/NumberField'

type Props = { floor: Floor; room: Room; dispatch: (c: Command) => DispatchResult }

export function RoomFields({ floor, room, dispatch }: Props) {
  const own = floor.roomHeights[room.id] !== undefined
  return (
    <div className="stack" data-testid="room-fields">
      <p className="muted small"><span className="mono">{(room.netArea / 1_000_000).toFixed(2)} m²</span> floor area</p>
      <NumberField label="Room height" value={roomHeight(floor, room.id)} onCommit={(v) => dispatch({ type: 'setRoomHeight', floorId: floor.id, roomId: room.id, value: v }).ok} />
      {own ? (
        <button type="button" className="btn-secondary" onClick={() => dispatch({ type: 'setRoomHeight', floorId: floor.id, roomId: room.id, value: null })}>
          Use the floor height ({Math.round(floor.wallHeight)} mm)
        </button>
      ) : (
        <p className="muted small">Same as the floor. Type a height to give this room its own.</p>
      )}
    </div>
  )
}
