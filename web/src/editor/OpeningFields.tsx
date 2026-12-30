// Width, sill, head and position of the selected door or window. Typed values are measurements.
import { NumberField } from '../ui/NumberField'
import type { Command, Opening, Wall } from '@designi/shared'
import type { DispatchResult } from '../store/projectStore'

type Field = 'width' | 'sill' | 'head' | 'offset'

const LABELS: Record<Field, string> = { width: 'Width', sill: 'Sill height', head: 'Head height', offset: 'From corner' }

function valueOf(o: Opening, f: Field): number {
  switch (f) {
    case 'width':
      return o.width.value
    case 'offset':
      return o.offset.value
    default:
      return o[f]
  }
}

function commandFor(o: Opening, f: Field, value: number): Command {
  switch (f) {
    case 'width':
      return { type: 'setOpeningWidth', openingId: o.id, value, source: 'typed' }
    case 'offset':
      return { type: 'setOpeningOffset', openingId: o.id, value, source: 'typed' }
    default:
      return { type: 'updateOpening', openingId: o.id, patch: { [f]: value } }
  }
}

export function OpeningFields({ opening, wall, dispatch }: { opening: Opening; wall: Wall; dispatch: (c: Command) => DispatchResult }) {
  const fields: Field[] = opening.kind === 'door' ? ['width', 'head', 'offset'] : ['width', 'sill', 'head', 'offset']
  return (
    <div className="stack" data-testid="opening-fields">
      {fields.map((f) => (
        <NumberField key={`${opening.id}-${f}`} label={LABELS[f]} value={valueOf(opening, f)} onCommit={(v) => dispatch(commandFor(opening, f, v)).ok} />
      ))}
      <p className="muted small">
        From corner {opening.anchorCorner === wall.from ? 'at the start' : 'at the end'} of the wall.
      </p>
    </div>
  )
}
