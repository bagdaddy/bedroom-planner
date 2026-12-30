import type { StoreApi } from 'zustand'
import { useProject, type ProjectState } from '../store/projectStore'

export type Step = 'draw' | 'measure' | 'model'

const STEPS: { id: Step; label: string }[] = [
  { id: 'draw', label: 'Draw' },
  { id: 'measure', label: 'Measure' },
  { id: 'model', label: '3D and export' },
]

type Props = { store: StoreApi<ProjectState>; step: Step; onStep?: (s: Step) => void; saveStatus?: string; locked?: readonly Step[] }

export function Header({ store, step, onStep, saveStatus = 'Saved on this device', locked = [] }: Props) {
  const name = useProject(store, (s) => s.history.present.name)
  return (
    <header className="header">
      <span className="brand">
        <svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30">
          <rect width="30" height="30" rx="9" fill="#17704F" />
          <path d="M8 8h14v14H8zM8 16h7M15 16v6M15 8v4" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <strong>Designi</strong>
      </span>
      <span className="header-sep" aria-hidden="true" />
      <span className="project-name">
        <span>{name}</span>
        <small data-testid="save-status">{saveStatus}</small>
      </span>
      <nav aria-label="Steps" className="steps">
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === step ? 'step' : undefined}
            disabled={(!onStep && s.id !== step) || locked.includes(s.id)}
            title={locked.includes(s.id) ? 'Unlocks when no wall is still unsure' : undefined}
            onClick={() => onStep?.(s.id)}
          >
            {s.label}
            {locked.includes(s.id) && <span className="visually-hidden"> (locked until verified)</span>}
          </button>
        ))}
      </nav>
    </header>
  )
}
