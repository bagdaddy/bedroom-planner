// Width, sill, head and position of the selected door or window. Typed values are measurements.
import { useState } from 'react'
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

function NumberField({ opening, field, dispatch }: { opening: Opening; field: Field; dispatch: (c: Command) => DispatchResult }) {
  const current = Math.round(valueOf(opening, field))
  const [text, setText] = useState(String(current))
  const [shown, setShown] = useState(current)
  // follow outside changes (undo, wall stretch) while not editing
  if (shown !== current) {
    setShown(current)
    setText(String(current))
  }
  const commit = () => {
    // an empty field means "never mind", not 0
    const value = text.trim() === '' ? Number.NaN : Number(text.replace(',', '.'))
    if (!Number.isFinite(value) || Math.round(value) === current) {
      setText(String(current))
      return
    }
    if (!dispatch(commandFor(opening, field, Math.round(value))).ok) setText(String(current))
  }
  return (
    <label className="field">
      <span>{LABELS[field]}</span>
      <span className="field-input">
        <input
          type="text"
          inputMode="numeric"
          className="mono"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <span className="muted">mm</span>
      </span>
    </label>
  )
}

export function OpeningFields({ opening, wall, dispatch }: { opening: Opening; wall: Wall; dispatch: (c: Command) => DispatchResult }) {
  const fields: Field[] = opening.kind === 'door' ? ['width', 'head', 'offset'] : ['width', 'sill', 'head', 'offset']
  return (
    <div className="stack" data-testid="opening-fields">
      {fields.map((f) => (
        <NumberField key={`${opening.id}-${f}`} opening={opening} field={f} dispatch={dispatch} />
      ))}
      <p className="muted small">
        From corner {opening.anchorCorner === wall.from ? 'at the start' : 'at the end'} of the wall.
      </p>
    </div>
  )
}
