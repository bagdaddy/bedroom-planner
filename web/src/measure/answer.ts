// Answers in the measurement loop: preview what a typed value does, and the commands that apply it.
import { applyCommand, solveFloor, type Cause, type Command, type Contradiction, type Floor, type Project, type Question } from '@designi/shared'

export type Preview =
  | { kind: 'ok'; floor: Floor }
  | { kind: 'contradiction'; contradiction: Contradiction }
  | { kind: 'invalid'; error: string }

/**
 * The command that records the answer, before the floor is solved. A diagonal becomes a
 * measurement with `measurementId`: the same id for the preview and the applied answer, so the
 * causes a preview names are the ids that get applied.
 */
function rawCommand(floorId: string, q: Question, value: number, measurementId: string): Command {
  return q.kind === 'wall'
    ? { type: 'setLength', wallId: q.wallId, value, source: 'typed' }
    : { type: 'addMeasurement', floorId, measurement: { id: measurementId, a: q.a, b: q.b, value, source: 'typed' } }
}

/** One undoable step: record the answer and straighten the floor. */
export function answerCommands(floorId: string, q: Question, value: number, measurementId: string): Command[] {
  return [rawCommand(floorId, q, value, measurementId), { type: 'solveFloor', floorId }]
}

export function previewAnswer(project: Project, floorId: string, q: Question, value: number, measurementId: string): Preview {
  if (!Number.isFinite(value) || value <= 0) return { kind: 'invalid', error: 'Enter a length above 0 mm.' }
  const r = applyCommand(project, rawCommand(floorId, q, value, measurementId))
  if (!r.ok) return { kind: 'invalid', error: r.error }
  const floor = r.project.floors.find((f) => f.id === floorId)!
  const s = solveFloor(floor)
  return s.ok ? { kind: 'ok', floor: s.floor } : { kind: 'contradiction', contradiction: s.contradiction }
}

/** `next`: the question to ask straight after, when a fix puts a value back to be measured. */
export type Fix = { kind: 'reenter'; suggested: number } | { kind: 'apply'; commands: Command[]; next?: Question }

/** Whether a typo cause points at the answer being typed now. */
export function isThisAnswer(q: Question, measurementId: string, cause: Cause): boolean {
  if (cause.kind !== 'typo') return false
  return q.kind === 'wall' ? cause.target === 'length' && cause.id === q.wallId : cause.target === 'measurement' && cause.id === measurementId
}

/**
 * How to resolve a contradiction by one cause. Nothing here invents a confirmed value: only the
 * user's own numbers are confirmed.
 * - The answer just typed is the typo: type it again (the value that would fit is suggested).
 * - Another value is the typo: keep the new answer, put that value back, and ask for it next
 *   (left alone, the solver would just infer it from the others and call the plan verified).
 * - Corners are not square: keep the answer, stop snapping them, and solve; the plan then asks
 *   whatever is still unsure.
 */
export function fixFor(floor: Floor, q: Question, value: number, measurementId: string, cause: Cause): Fix {
  const answer = rawCommand(floor.id, q, value, measurementId)
  const solve: Command = { type: 'solveFloor', floorId: floor.id }
  if (cause.kind === 'typo') {
    if (isThisAnswer(q, measurementId, cause)) return { kind: 'reenter', suggested: cause.impliedValue }
    if (cause.target === 'measurement') {
      const m = floor.measurements.find((x) => x.id === cause.id)
      const next: Question | undefined = m && { kind: 'diagonal', a: m.a, b: m.b, suggested: cause.impliedValue }
      return { kind: 'apply', commands: [answer, { type: 'deleteMeasurement', measurementId: cause.id }, solve], ...(next ? { next } : {}) }
    }
    return { kind: 'apply', commands: [answer, { type: 'clearLength', wallId: cause.id }, solve], next: { kind: 'wall', wallId: cause.id, suggested: cause.impliedValue } }
  }
  return { kind: 'apply', commands: [answer, ...cause.cornerIds.map((c): Command => ({ type: 'snapOff', cornerId: c })), solve] }
}
