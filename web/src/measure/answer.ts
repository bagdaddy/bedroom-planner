// Answers in the measurement loop: preview what a typed value does, and the commands that apply it.
import { applyCommand, solveFloor, type Cause, type Command, type Contradiction, type Floor, type Project, type Question } from '@designi/shared'
import type { MakeId } from '../editor/wallTool'

export type Preview =
  | { kind: 'ok'; floor: Floor }
  | { kind: 'contradiction'; contradiction: Contradiction }
  | { kind: 'invalid'; error: string }

/** The command that records the answer, before the floor is solved. */
function rawCommand(floorId: string, q: Question, value: number, makeId: MakeId): Command {
  return q.kind === 'wall'
    ? { type: 'setLength', wallId: q.wallId, value, source: 'typed' }
    : { type: 'addMeasurement', floorId, measurement: { id: makeId('m'), a: q.a, b: q.b, value, source: 'typed' } }
}

/** One undoable step: record the answer and straighten the floor. */
export function answerCommands(floorId: string, q: Question, value: number, makeId: MakeId): Command[] {
  return [rawCommand(floorId, q, value, makeId), { type: 'solveFloor', floorId }]
}

export function previewAnswer(project: Project, floorId: string, q: Question, value: number): Preview {
  if (!Number.isFinite(value) || value <= 0) return { kind: 'invalid', error: 'Enter a length above 0 mm.' }
  const r = applyCommand(project, rawCommand(floorId, q, value, () => 'm-preview'))
  if (!r.ok) return { kind: 'invalid', error: r.error }
  const floor = r.project.floors.find((f) => f.id === floorId)!
  const s = solveFloor(floor)
  return s.ok ? { kind: 'ok', floor: s.floor } : { kind: 'contradiction', contradiction: s.contradiction }
}

/**
 * Commands that resolve a contradiction by one cause, keeping the answer just typed where possible:
 * a typo elsewhere takes its implied value; a typo in this answer is replaced; a corner that is
 * not square stops snapping (the caller should then ask for its diagonal).
 */
export function fixCommands(floorId: string, q: Question, value: number, cause: Cause, makeId: MakeId): Command[] | null {
  const solve: Command = { type: 'solveFloor', floorId }
  if (cause.kind === 'typo') {
    const isThis = q.kind === 'wall' && q.wallId === cause.id
    if (isThis) return [rawCommand(floorId, q, cause.impliedValue, makeId), solve]
    const other: Command = cause.id.startsWith('m')
      ? { type: 'setMeasurement', measurementId: cause.id, value: cause.impliedValue, source: 'typed' }
      : { type: 'setLength', wallId: cause.id, value: cause.impliedValue, source: 'typed' }
    return [rawCommand(floorId, q, value, makeId), other, solve]
  }
  return [rawCommand(floorId, q, value, makeId), ...cause.cornerIds.map((c): Command => ({ type: 'snapOff', cornerId: c })), solve]
}
