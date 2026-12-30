// A millimetre field that commits on blur or Enter. An empty or unreadable entry restores the
// current value; a refused commit does too.
import { useState } from 'react'

type Props = { label: string; value: number; onCommit: (value: number) => boolean; unit?: string }

export function NumberField({ label, value, onCommit, unit = 'mm' }: Props) {
  const current = Math.round(value)
  const [text, setText] = useState(String(current))
  const [shown, setShown] = useState(current)
  // follow outside changes (undo, wall stretch) while not editing
  if (shown !== current) {
    setShown(current)
    setText(String(current))
  }
  const commit = () => {
    // an empty field means "never mind", not 0
    const v = text.trim() === '' ? Number.NaN : Number(text.replace(/\s/g, '').replace(',', '.'))
    if (!Number.isFinite(v) || Math.round(v) === current || !onCommit(Math.round(v))) setText(String(current))
  }
  return (
    <label className="field">
      <span>{label}</span>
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
        <span className="muted">{unit}</span>
      </span>
    </label>
  )
}
