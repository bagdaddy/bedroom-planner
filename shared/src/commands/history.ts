// Undo and redo built on commands. Each step stores the project before and after; Immer's
// structural sharing keeps that cheap, and it makes undo exact for any command.
import { freeze } from 'immer'
import type { Project } from '../model/schema'
import { applyCommand } from './apply'
import { labelOf, type Command } from './types'

export type Step = { readonly label: string; readonly command: Command; readonly project: Project }

export type History = {
  readonly past: readonly Step[]
  readonly present: Project
  readonly future: readonly Step[]
}

export type ExecuteResult = { ok: true; history: History } | { ok: false; error: string; history: History }

/** Steps kept for undo. */
export const HISTORY_LIMIT = 200

export function createHistory(project: Project): History {
  return { past: [], present: freeze(project, true), future: [] }
}

export function execute(h: History, command: Command): ExecuteResult {
  const r = applyCommand(h.present, command)
  if (!r.ok) return { ok: false, error: r.error, history: h }
  if (r.project === h.present) return { ok: true, history: h }
  const step: Step = { label: labelOf(command), command, project: h.present }
  return {
    ok: true,
    history: { past: [...h.past, step].slice(-HISTORY_LIMIT), present: r.project, future: [] },
  }
}

export function undo(h: History): History {
  const last = h.past[h.past.length - 1]
  if (!last) return h
  return {
    past: h.past.slice(0, -1),
    present: last.project,
    future: [{ ...last, project: h.present }, ...h.future],
  }
}

export function redo(h: History): History {
  const next = h.future[0]
  if (!next) return h
  return {
    past: [...h.past, { ...next, project: h.present }],
    present: next.project,
    future: h.future.slice(1),
  }
}

export const canUndo = (h: History): boolean => h.past.length > 0
export const canRedo = (h: History): boolean => h.future.length > 0
