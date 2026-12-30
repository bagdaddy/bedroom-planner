// The measuring side panel (design: Review artboard): one question at a time, a big mm field,
// Confirm / Skip, what comes next, and whether the plan is verified.
import type { Cause, Floor, Question } from '@designi/shared'
import type { MeasureSession } from './useMeasureSession'

const mm = (v: number) => Math.round(v).toLocaleString('lt-LT')

function title(q: Question): string {
  return q.kind === 'wall' ? 'Measure the highlighted wall' : 'Measure corner to corner across the room'
}

function hint(q: Question): string {
  return q.kind === 'wall' ? 'Corner to corner along the green wall.' : 'Along the green dashed line, from one corner to the other.'
}

function describeCause(c: Cause, floor: Floor): string {
  if (c.kind === 'typo') {
    const isWall = floor.walls.some((w) => w.id === c.id)
    return `${isWall ? 'Wall' : 'Measurement'} ${c.id} was ${mm(c.impliedValue)} mm`
  }
  return c.cornerIds.length === 1 ? 'That corner is not square' : 'Those corners are not square'
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="stack-tight">
      <div className="progress-head">
        <span>{total > done ? `Measurement ${done + 1} of ${total}` : 'All measured'}</span>
        <span>{done} confirmed</span>
      </div>
      <div role="progressbar" aria-label="Measurements confirmed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="progress">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} data-state={i < done ? 'done' : i === done ? 'now' : 'todo'} />
        ))}
      </div>
    </div>
  )
}

function Pending({ s, floor }: { s: MeasureSession; floor: Floor }) {
  if (!s.pending) return null
  if (s.pending.kind === 'lidar') {
    return (
      <div role="alertdialog" aria-labelledby="lidar-title" className="notice notice-warn stack-tight">
        <strong id="lidar-title">That is {mm(Math.abs(s.pending.differenceMm))} mm from the scan.</strong>
        <span>Check the tape and the corners. Use your value anyway?</span>
        <div className="row">
          <button type="button" className="btn-primary" onClick={() => s.confirm(true)}>Use {s.text} mm</button>
          <button type="button" className="btn-secondary" onClick={s.dismiss}>Re-enter</button>
        </div>
      </div>
    )
  }
  const { contradiction } = s.pending
  return (
    <div role="alertdialog" aria-labelledby="contra-title" className="notice notice-warn stack-tight" data-testid="contradiction">
      <strong id="contra-title">These measurements cannot all be true.</strong>
      <span>{contradiction.message}</span>
      {contradiction.causes.length > 0 && <span>Most likely:</span>}
      <div className="stack-tight">
        {contradiction.causes.map((c, i) => (
          <button key={i} type="button" className="btn-secondary" onClick={() => s.resolve(c)}>
            {describeCause(c, floor)}
            {c.kind === 'not-square' ? ' — measure the diagonal' : ''}
          </button>
        ))}
        <button type="button" className="btn-secondary" onClick={s.dismiss}>Re-enter</button>
      </div>
    </div>
  )
}

export function MeasurePanel({ s, floor, onExport }: { s: MeasureSession; floor: Floor; onExport: () => void }) {
  const q = s.question
  const total = s.answered + s.plan.questions.length + (q && !s.plan.questions.includes(q) ? 1 : 0)
  const next = s.plan.questions.filter((x) => x !== q).slice(0, 3)
  return (
    <aside className="side">
      <div className="card" aria-label="Measuring">
        <Progress done={s.answered} total={Math.max(total, s.answered)} />
        {q ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              s.confirm()
            }}
          >
            <h1 className="side-title">{title(q)}</h1>
            <p className="muted">{hint(q)}</p>
            <label htmlFor="measure-value" className="field-label">Length</label>
            <div className="big-input">
              <input
                id="measure-value"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className="mono"
                value={s.text}
                placeholder={q.suggested > 0 ? String(q.suggested) : ''}
                onChange={(e) => s.setText(e.target.value)}
              />
              <span className="mono muted">mm</span>
            </div>
            {q.suggested > 0 && (
              <p className="muted small">Your sketch suggests about <span className="mono">{mm(q.suggested)}</span></p>
            )}
            {s.preview?.kind === 'invalid' && <p role="alert" className="error-text">{s.preview.error}</p>}
            <Pending s={s} floor={floor} />
            <div className="row">
              <button type="submit" className="btn-primary grow" disabled={s.text.trim() === '' || s.pending !== null}>Confirm</button>
              <button type="button" className="btn-secondary" onClick={s.skip}>Skip</button>
            </div>
          </form>
        ) : (
          <section className="stack">
            <h1 className="side-title">{s.verified ? 'Plan verified' : 'Nothing more to ask'}</h1>
            <p className="muted">
              {s.verified
                ? 'Every wall is measured closely enough. You can go on to 3D and export.'
                : 'Some walls are still unsure, but you skipped the measurements that would settle them. Tap a dashed wall to measure it.'}
            </p>
          </section>
        )}
        {next.length > 0 && (
          <section className="stack-tight">
            <h2 className="eyebrow">Next up</h2>
            <ol className="next-list">
              {next.map((x, i) => (
                <li key={i}><span className="mono badge">{s.answered + i + 2}</span>{x.kind === 'wall' ? `Wall ${x.wallId}` : 'A diagonal'}</li>
              ))}
            </ol>
          </section>
        )}
        {s.verified ? (
          <div className="stack-tight">
            <p className="notice notice-ok" data-testid="verified"><strong>Verified.</strong> Export is unlocked.</p>
            <button type="button" className="btn-primary" onClick={onExport}>Go to 3D and export</button>
          </div>
        ) : (
          <p className="notice notice-warn" data-testid="not-verified"><strong>Not verified yet.</strong> Export unlocks when no wall is still unsure.</p>
        )}
      </div>
    </aside>
  )
}
