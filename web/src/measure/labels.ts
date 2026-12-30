// Names people can read for walls, corners and measurements: walls are numbered in drawing order,
// and the same numbers are shown on the plan while measuring.
import type { Cause, Contradiction, Floor } from '@designi/shared'

const mm = (v: number) => Math.round(v).toLocaleString('lt-LT')

export function wallNumber(floor: Floor, wallId: string): number | null {
  const i = floor.walls.findIndex((w) => w.id === wallId)
  return i < 0 ? null : i + 1
}

export function wallLabel(floor: Floor, wallId: string): string {
  const n = wallNumber(floor, wallId)
  return n === null ? 'A wall' : `Wall ${n}`
}

function wallsAt(floor: Floor, cornerId: string): number[] {
  return floor.walls.flatMap((w, i) => (w.from === cornerId || w.to === cornerId ? [i + 1] : []))
}

function cornersLabel(floor: Floor, cornerIds: readonly string[]): string {
  if (cornerIds.length === 2) {
    const [a, b] = cornerIds
    const i = floor.walls.findIndex((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))
    if (i >= 0) return `The corners at both ends of wall ${i + 1} are not square`
  }
  if (cornerIds.length === 1) {
    const walls = wallsAt(floor, cornerIds[0]!)
    if (walls.length >= 2) return `The corner between walls ${walls.join(' and ')} is not square`
  }
  return 'Some corners are not square'
}

/** The button text for one cause. `thisAnswer` marks a typo in the value just typed. */
export function causeLabel(c: Cause, floor: Floor, thisAnswer: boolean): string {
  if (c.kind === 'not-square') return `${cornersLabel(floor, c.cornerIds)}: keep my value`
  if (thisAnswer) return `I typed it wrong (about ${mm(c.impliedValue)} mm would fit): re-enter`
  const what = c.target === 'length' ? wallLabel(floor, c.id) : 'A diagonal measured earlier'
  return `${what} may be wrong (about ${mm(c.impliedValue)} mm would fit): measure it again`
}

/** The dialog's one-line explanation, naming the values in conflict by wall number. */
export function contradictionText(c: Contradiction, floor: Floor): string {
  if (c.involved.some((i) => i.kind === 'opening')) return 'A measured door or window no longer fits its wall.'
  const names = c.involved.flatMap((i) => {
    if (i.kind === 'length') {
      const w = floor.walls.find((x) => x.id === i.id)
      return w?.length.confirmed ? [`${wallLabel(floor, i.id)} (${mm(w.length.value)} mm)`] : []
    }
    if (i.kind === 'measurement') {
      const m = floor.measurements.find((x) => x.id === i.id)
      return [m ? `the diagonal (${mm(m.value.value)} mm)` : 'the diagonal you just typed']
    }
    return []
  })
  return names.length > 0 ? `In conflict: ${[...new Set(names)].join(', ')}.` : 'The plan cannot settle with these values.'
}
