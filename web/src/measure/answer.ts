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

export type Fix = { kind: 'reenter'; suggested: number } | { kind: 'apply'; commands: Command[] }

/** Whether a typo cause points at the answer being typed now. */
export function isThisAnswer(q: Question, measurementId: string, cause: Cause): boolean {
  if (cause.kind !== 'typo') return false
  return q.kind === 'wall' ? cause.target === 'length' && cause.id === q.wallId : cause.target === 'measurement' && cause.id === measurementId
}

/**
 * How to resolve a contradiction by one cause. Nothing here invents a confirmed value: only the
 * user's own numbers are confirmed.
 * - The answer just typed is the typo: type it again (the value that would fit is suggested).
 * - Another value is the typo: keep the new answer and mark that value doubted (Floor.recheck),
 *   so the plan asks for it first and stays unverified until it is measured again.
 * - Corners are not square: keep the answer, stop snapping them, and solve; the plan then asks
 *   whatever is still unsure.
 */
export function fixFor(floor: Floor, q: Question, value: number, measurementId: string, cause: Cause): Fix {
  const answer = rawCommand(floor.id, q, value, measurementId)
  const solve: Command = { type: 'solveFloor', floorId: floor.id }
  if (cause.kind === 'typo') {
    if (isThisAnswer(q, measurementId, cause)) return { kind: 'reenter', suggested: cause.impliedValue }
    const doubt: Command = cause.target === 'measurement'
      ? { type: 'doubtMeasurement', measurementId: cause.id }
      : { type: 'clearLength', wallId: cause.id }
    return { kind: 'apply', commands: [answer, doubt, solve] }
  }
  return { kind: 'apply', commands: [answer, ...cause.cornerIds.map((c): Command => ({ type: 'snapOff', cornerId: c })), solve] }
}
