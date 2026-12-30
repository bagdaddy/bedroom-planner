// State of the measurement loop on screen: which question is asked, the typed value, its live
// preview, and the LiDAR and contradiction confirmations. The model changes only through dispatch.
import { useMemo, useState } from 'react'
import { measurePlan, needsConfirmation, type Cause, type Command, type Contradiction, type Floor, type MeasurePlan, type Project, type Question } from '@designi/shared'
import type { DispatchResult } from '../store/projectStore'
import { newId } from '../editor/ids'
import { answerCommands, fixCommands, previewAnswer, type Preview } from './answer'

export type Pending = { kind: 'lidar'; differenceMm: number } | { kind: 'contradiction'; contradiction: Contradiction } | null

export type MeasureSession = {
  plan: MeasurePlan
  question: Question | null
  /** Questions answered so far on this floor (typed walls and measurements). */
  answered: number
  verified: boolean
  text: string
  setText: (t: string) => void
  preview: Preview | null
  pending: Pending
  confirm: (force?: boolean) => void
  skip: () => void
  askWall: (wallId: string) => void
  resolve: (cause: Cause) => void
  dismiss: () => void
}

const EMPTY: MeasurePlan = { questions: [], unsure: [] }

export function questionKey(q: Question): string {
  return q.kind === 'wall' ? q.wallId : [q.a, q.b].sort().join('~')
}

function parseMm(text: string): number | null {
  const v = Number(text.replace(/\s/g, '').replace(',', '.'))
  return text.trim() !== '' && Number.isFinite(v) ? Math.round(v) : null
}

type Args = { project: Project; floor: Floor; dispatch: (c: Command) => DispatchResult; enabled: boolean }

export function useMeasureSession({ project, floor, dispatch, enabled }: Args): MeasureSession {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set())
  const [override, setOverride] = useState<Question | null>(null)
  const [text, setText] = useState('')
  const [pending, setPending] = useState<Pending>(null)

  const plan = useMemo(() => (enabled ? measurePlan(floor, skipped) : EMPTY), [enabled, floor, skipped])
  const verified = enabled && floor.walls.length > 0 && plan.unsure.length === 0
  const question = override ?? plan.questions[0] ?? null
  const value = parseMm(text)
  const preview = useMemo(
    () => (enabled && question && value !== null ? previewAnswer(project, floor.id, question, value) : null),
    [enabled, project, floor.id, question, value],
  )
  const answered = floor.walls.filter((w) => w.length.confirmed).length + floor.measurements.filter((m) => m.value.confirmed).length

  const reset = () => {
    setText('')
    setOverride(null)
    setPending(null)
  }

  const apply = (commands: Command[], label: string) => {
    if (dispatch({ type: 'batch', label, commands }).ok) reset()
  }

  const confirm = (force = false) => {
    if (!question || value === null || preview?.kind === 'invalid') return
    if (!force && question.kind === 'wall') {
      const wall = floor.walls.find((w) => w.id === question.wallId)
      if (wall && needsConfirmation(wall, value)) {
        setPending({ kind: 'lidar', differenceMm: Math.round(value - wall.length.value) })
        return
      }
    }
    if (preview?.kind === 'contradiction') {
      setPending({ kind: 'contradiction', contradiction: preview.contradiction })
      return
    }
    apply(answerCommands(floor.id, question, value, newId), 'Measure')
  }

  const resolve = (cause: Cause) => {
    if (!question || value === null) return
    const commands = fixCommands(floor.id, question, value, cause, newId)
    if (!commands) return
    if (cause.kind === 'not-square') {
      // keep the value and stop snapping the corner, then ask for the diagonal across it
      if (dispatch({ type: 'batch', label: 'Measure', commands: commands.slice(0, -1) }).ok) {
        setText('')
        setPending(null)
        setOverride({ kind: 'diagonal', a: cause.askDiagonal.a, b: cause.askDiagonal.b, suggested: 0 })
      }
      return
    }
    apply(commands, 'Measure')
  }

  return {
    plan,
    question,
    answered,
    verified,
    text,
    setText,
    preview,
    pending,
    confirm,
    skip: () => {
      if (question) setSkipped((s) => new Set([...s, questionKey(question)]))
      reset()
    },
    askWall: (wallId) => {
      const wall = floor.walls.find((w) => w.id === wallId)
      if (!wall) return
      setOverride({ kind: 'wall', wallId, suggested: Math.round(wall.length.value) })
      setText('')
      setPending(null)
    },
    resolve,
    dismiss: () => setPending(null),
  }
}
