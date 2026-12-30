// The drawing editor: tools, selection, pan and zoom over one floor.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { StoreApi } from 'zustand'
import type { Command, Floor } from '@designi/shared'
import { useProject, type ProjectState } from '../store/projectStore'
import { PlanSvg } from './PlanSvg'
import { usePointerGestures } from './usePointerGestures'
import { DEFAULT_VIEW, pan, toScreen, toWorld, zoomAt, type View } from './viewport'
import { planWallClick } from './wallTool'
import { planFreehand } from './freehandTool'
import { planOpeningTap } from './openingTool'
import { newId } from './ids'
import { Toolbar, type Tool } from './Toolbar'
import { SelectionPanel } from './SelectionPanel'
import { hitTest, roomAt } from './hit'
import { floorBelow } from '../floors/floorOrder'
import { deleteCommandFor } from './selection'
import { useMeasureSession } from '../measure/useMeasureSession'
import { MeasurePanel } from '../measure/MeasurePanel'

/** Screen px within which a click lands on an existing corner or wall. */
const SNAP_PX = 22

type Drag = { cornerId: string; x: number; y: number } | null

export type EditorMode = 'draw' | 'measure'

type EditorProps = { store: StoreApi<ProjectState>; floorId: string; mode?: EditorMode; onExport?: () => void; onFloorDeleted?: () => void }

export function Editor({ store, floorId, mode = 'draw', onExport = () => {}, onFloorDeleted = () => {} }: EditorProps) {
  const project = useProject(store, (s) => s.history.present)
  const dispatch = useProject(store, (s) => s.dispatch)
  const undo = useProject(store, (s) => s.undo)
  const redo = useProject(store, (s) => s.redo)
  const canUndo = useProject(store, (s) => s.history.past.length > 0)
  const canRedo = useProject(store, (s) => s.history.future.length > 0)
  const lastError = useProject(store, (s) => s.lastError)

  const floor = project.floors.find((f) => f.id === floorId) ?? project.floors[0]!
  const [tool, setTool] = useState<Tool>('wall')
  const [view, setView] = useState<View>(DEFAULT_VIEW)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [chain, setChain] = useState<string | null>(null)
  // why the last tool action did nothing, when the store did not refuse a command itself. It is
  // shown only until the plan changes or the store reports something newer.
  const [toolError, setToolError] = useState<{ text: string; project: unknown; storeError: string | null } | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<Drag>(null)
  /** The freehand stroke being drawn, in world mm. */
  const [stroke, setStroke] = useState<{ x: number; y: number }[] | null>(null)
  const panning = useRef(false)

  const run = useCallback((commands: Command[], label: string) => {
    if (commands.length === 0) return true
    const cmd: Command = commands.length === 1 ? commands[0]! : { type: 'batch', label, commands }
    return dispatch(cmd).ok
  }, [dispatch])

  const measuring = mode === 'measure'
  // a selection made while drawing does not carry into measuring (adjusted during render, not in an effect)
  const [wasMeasuring, setWasMeasuring] = useState(measuring)
  if (wasMeasuring !== measuring) {
    setWasMeasuring(measuring)
    if (measuring) {
      setSelectedId(null)
      setChain(null)
    }
  }
  const session = useMeasureSession({ project, floor, dispatch, enabled: measuring })
  const previewFloor = measuring && session.preview?.kind === 'ok' ? session.preview.floor : null

  const shown: Floor = useMemo(() => {
    if (previewFloor) return previewFloor
    if (!drag) return floor
    return { ...floor, corners: floor.corners.map((c) => (c.id === drag.cornerId ? { ...c, x: drag.x, y: drag.y } : c)) }
  }, [floor, drag, previewFloor])

  const radiusMm = SNAP_PX / view.scale

  const gestures = usePointerGestures({
    onTap: (p, target) => {
      const world = toWorld(view, p)
      if (measuring) {
        const t = hitTest(floor, world, radiusMm)
        if (t.kind === 'wall') session.askWall(t.id)
        return
      }
      if (tool === 'wall') {
        const click = planWallClick(floor, world, radiusMm, chain, newId)
        if (run(click.commands, 'Draw wall')) setChain(click.ends ? null : click.cornerId)
        return
      }
      if (tool === 'door' || tool === 'window') {
        const cmd = planOpeningTap(floor, world, radiusMm, tool, newId)
        if (cmd?.type === 'addOpening' && run([cmd], 'Add opening')) setSelectedId(cmd.opening.id)
        return
      }
      const hitKind = target.getAttribute('data-hit')
      const id = target.getAttribute('data-id')
      if (hitKind && id) setSelectedId(id)
      else {
        const t = hitTest(floor, world, radiusMm)
        setSelectedId(t.kind === 'free' ? roomAt(floor, world) : t.id)
      }
    },
    onDragStart: (p, target) => {
      const world = toWorld(view, p)
      if (measuring) {
        panning.current = true
        return false
      }
      if (tool === 'freehand') {
        setStroke([world])
        setToolError(null)
        return true
      }
      const t = hitTest(floor, world, radiusMm)
      const isCorner = target.getAttribute('data-hit') === 'corner' || t.kind === 'corner'
      if (tool === 'select' && isCorner) {
        const id = target.getAttribute('data-hit') === 'corner' ? target.getAttribute('data-id')! : (t as { id: string }).id
        const c = floor.corners.find((x) => x.id === id)
        if (c) {
          setSelectedId(id)
          setDrag({ cornerId: id, x: c.x, y: c.y })
          return true
        }
      }
      panning.current = true
      return false
    },
    onDragMove: (p, delta) => {
      if (stroke) {
        const w = toWorld(view, p)
        setStroke((s) => (s ? [...s, w] : s))
      } else if (drag) {
        const w = toWorld(view, p)
        setDrag({ ...drag, x: w.x, y: w.y })
      } else if (panning.current) {
        setView((v) => pan(v, delta.x, delta.y))
      }
    },
    onDragEnd: () => {
      if (stroke) {
        const plan = planFreehand(project, floor.id, stroke, radiusMm, newId)
        if (plan.ok) run(plan.commands, 'Draw freehand')
        setToolError(plan.ok ? null : { text: plan.error, project, storeError: lastError })
      }
      setStroke(null)
      if (drag) run([{ type: 'moveCorner', cornerId: drag.cornerId, x: Math.round(drag.x), y: Math.round(drag.y) }], 'Move corner')
      setDrag(null)
      panning.current = false
    },
    onPinch: (factor, center, delta) => setView((v) => pan(zoomAt(v, factor, center), delta.x, delta.y)),
    onHover: (p) => setHover(toWorld(view, p)),
  })

  const deleteSelected = useCallback(() => {
    const cmd = selectedId ? deleteCommandFor(project, selectedId) : null
    if (cmd && dispatch(cmd).ok) setSelectedId(null)
  }, [project, selectedId, dispatch])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (e.key === 'Escape') {
        setChain(null)
        setSelectedId(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !measuring) {
        // measuring hides the selection, so nothing may be deleted from there
        deleteSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, deleteSelected, measuring])



  const toolErrorFresh = toolError !== null && toolError.project === project && toolError.storeError === lastError && !measuring
  const shownError = toolErrorFresh ? toolError.text : lastError
  const asking = session.question
  const askingWallId = measuring && asking?.kind === 'wall' ? asking.wallId : null
  const diagonal = measuring && asking?.kind === 'diagonal'
    ? [shown.corners.find((c) => c.id === asking.a), shown.corners.find((c) => c.id === asking.b)]
    : null
  const chainStart = chain ? floor.corners.find((c) => c.id === chain) : undefined
  const rubber = tool === 'wall' && chainStart && hover ? { a: toScreen(view, chainStart), b: toScreen(view, hover) } : null

  return (
    <div className="editor">
      <div className="editor-canvas">
        <div className="canvas-top">
          <div className="pill-group" role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" onClick={() => setView((v) => zoomAt(v, 1 / 1.25, { x: 400, y: 300 }))}>−</button>
            <span className="mono zoom-level">{Math.round((view.scale / DEFAULT_VIEW.scale) * 100)}%</span>
            <button type="button" aria-label="Zoom in" onClick={() => setView((v) => zoomAt(v, 1.25, { x: 400, y: 300 }))}>+</button>
          </div>
        </div>
        <svg
          className="plan"
          data-testid="plan"
          role="application"
          aria-label="Floor plan editor"
          data-tool={tool}
          {...gestures}
          onWheel={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            setView((v) => zoomAt(v, e.deltaY < 0 ? 1.1 : 1 / 1.1, { x: e.clientX - rect.left, y: e.clientY - rect.top }))
          }}
        >
          <PlanSvg floor={shown} view={view} selectedId={measuring ? null : selectedId} showConfidence={measuring} askingWallId={askingWallId} ghost={previewFloor ? floor : null} below={measuring ? null : floorBelow(project, floor.id)} />
          {diagonal?.[0] && diagonal[1] && (() => {
            const a = toScreen(view, diagonal[0])
            const b = toScreen(view, diagonal[1])
            return <line data-testid="asking-diagonal" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--wall-active)" strokeWidth={5} strokeDasharray="10 8" strokeLinecap="round" pointerEvents="none" />
          })()}
          {stroke && stroke.length > 1 && (
            <polyline
              data-testid="freehand-stroke"
              points={stroke.map((w) => toScreen(view, w)).map((q) => `${q.x},${q.y}`).join(' ')}
              fill="none"
              stroke="var(--wall-active)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}
          {rubber && <line x1={rubber.a.x} y1={rubber.a.y} x2={rubber.b.x} y2={rubber.b.y} stroke="var(--wall-active)" strokeWidth={3} strokeDasharray="6 6" pointerEvents="none" />}
        </svg>
        {shownError && <p role="alert" className="error-toast">{shownError}</p>}
        {!measuring && <Toolbar
          tool={tool}
          onTool={(t) => {
            setTool(t)
            setChain(null)
          }}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
        />}
      </div>
      {measuring
        ? <MeasurePanel s={session} floor={floor} onExport={onExport} />
        : <SelectionPanel project={project} floor={floor} selectedId={selectedId} onDelete={deleteSelected} onFloorDeleted={onFloorDeleted} dispatch={dispatch} />}
    </div>
  )
}
