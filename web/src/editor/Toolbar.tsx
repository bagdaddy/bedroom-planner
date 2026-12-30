// The drawing toolbar. Buttons are at least 44 px for touch.
export type Tool = 'freehand' | 'wall' | 'door' | 'window' | 'select'

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'freehand', label: 'Freehand', icon: 'M3 17c3-6 5-2 8-7s4-6 6-3 3 1 4-3M3 21h18' },
  { id: 'wall', label: 'Wall', icon: 'M4 20V4h16M4 12h8v8' },
  { id: 'door', label: 'Door', icon: 'M5 21V4h9v17M14 21a9 9 0 0 0 6-9' },
  { id: 'window', label: 'Window', icon: 'M4 5h16v14H4zM12 5v14M4 12h16' },
  { id: 'select', label: 'Select', icon: 'M5 3l14 8-6 2-2 6z' },
]

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

type Props = {
  tool: Tool
  onTool: (t: Tool) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  enabled?: readonly Tool[]
}

export function Toolbar({ tool, onTool, onUndo, onRedo, canUndo, canRedo, enabled }: Props) {
  return (
    <div role="toolbar" aria-label="Drawing tools" className="toolbar">
      {TOOLS.filter((t) => !enabled || enabled.includes(t.id)).map((t) => (
        <button key={t.id} type="button" aria-pressed={tool === t.id} className="tool" onClick={() => onTool(t.id)}>
          <Icon d={t.icon} />
          {t.label}
        </button>
      ))}
      <span className="toolbar-sep" aria-hidden="true" />
      <button type="button" className="tool" onClick={onUndo} disabled={!canUndo}>
        <Icon d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" />
        Undo
      </button>
      <button type="button" className="tool" onClick={onRedo} disabled={!canRedo}>
        <Icon d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 12" />
        Redo
      </button>
    </div>
  )
}
