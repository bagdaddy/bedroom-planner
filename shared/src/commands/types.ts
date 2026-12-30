// Every change to the model is one of these named, JSON-serialisable commands.
// The UI, undo/redo, and later an AI agent or MCP server all speak this language.
import type { Opening, Source } from '../model/schema'
import type { FloorPatch } from './floors'

type Measured = 'typed' | 'laser'

export type Command =
  | { type: 'renameProject'; name: string }
  | { type: 'addFloor'; floor: { id: string; name: string; elevation: number; wallHeight?: number; slabThickness?: number } }
  | { type: 'setFloor'; floorId: string; patch: FloorPatch }
  | { type: 'deleteFloor'; floorId: string }
  /** The point (usually a stairwell corner) that lines this floor up with the others. */
  | { type: 'setReferencePoint'; floorId: string; x: number; y: number }
  /** Move the floor so its reference point lands on the other floor's. */
  | { type: 'alignFloor'; floorId: string; toFloorId: string }
  | { type: 'setWallHeight'; floorId: string; value: number }
  | { type: 'setRoomHeight'; floorId: string; roomId: string; value: number | null }
  | { type: 'addCorner'; floorId: string; corner: { id: string; x: number; y: number }; source?: Source }
  | { type: 'moveCorner'; cornerId: string; x: number; y: number }
  | { type: 'deleteCorner'; cornerId: string }
  | { type: 'addWall'; floorId: string; wall: { id: string; from: string; to: string; thickness?: number }; source?: Source }
  | { type: 'deleteWall'; wallId: string }
  | { type: 'splitWall'; wallId: string; newCornerId: string; newWallId: string; at: { x: number; y: number } }
  | { type: 'setLength'; wallId: string; value: number; source: Measured }
  /** The wall's length is no longer trusted: keep the value, but ask for it again. */
  | { type: 'clearLength'; wallId: string }
  | { type: 'setThickness'; wallId: string; value: number; source: Measured }
  | { type: 'setCarriesFurniture'; wallId: string; value: boolean }
  | { type: 'addOpening'; wallId: string; opening: Opening }
  | { type: 'updateOpening'; openingId: string; patch: Partial<Pick<Opening, 'kind' | 'sill' | 'head'>> }
  | { type: 'setOpeningOffset'; openingId: string; value: number; source: Measured; anchorCorner?: string }
  | { type: 'setOpeningWidth'; openingId: string; value: number; source: Measured }
  | { type: 'deleteOpening'; openingId: string }
  | { type: 'addMeasurement'; floorId: string; measurement: { id: string; a: string; b: string; value: number; source: Measured } }
  | { type: 'setMeasurement'; measurementId: string; value: number; source: Measured }
  | { type: 'deleteMeasurement'; measurementId: string }
  /** The measurement is doubted: remove it and ask for that diagonal again. */
  | { type: 'doubtMeasurement'; measurementId: string }
  | { type: 'setAnchor'; floorId: string; cornerId: string | null }
  | { type: 'snapOff'; cornerId: string }
  | { type: 'snapOn'; cornerId: string }
  | { type: 'mergeWalls'; cornerId: string }
  | { type: 'solveFloor'; floorId: string }
  | { type: 'batch'; label: string; commands: readonly Command[] }

export type CommandType = Command['type']

const LABELS: Readonly<Record<CommandType, string>> = {
  renameProject: 'Rename project',
  addFloor: 'Add floor',
  setFloor: 'Edit floor',
  deleteFloor: 'Delete floor',
  setReferencePoint: 'Set reference point',
  alignFloor: 'Align floor',
  setWallHeight: 'Set wall height',
  setRoomHeight: 'Set room height',
  addCorner: 'Add corner',
  moveCorner: 'Move corner',
  deleteCorner: 'Delete corner',
  addWall: 'Add wall',
  deleteWall: 'Delete wall',
  splitWall: 'Split wall',
  setLength: 'Set length',
  clearLength: 'Measure again',
  setThickness: 'Set thickness',
  setCarriesFurniture: 'Mark furniture wall',
  addOpening: 'Add opening',
  updateOpening: 'Edit opening',
  setOpeningOffset: 'Set opening position',
  setOpeningWidth: 'Set opening width',
  deleteOpening: 'Delete opening',
  addMeasurement: 'Add measurement',
  setMeasurement: 'Set measurement',
  deleteMeasurement: 'Delete measurement',
  doubtMeasurement: 'Measure again',
  setAnchor: 'Set anchor',
  snapOff: 'Keep drawn angle',
  snapOn: 'Snap angle',
  mergeWalls: 'Join walls',
  solveFloor: 'Straighten',
  batch: 'Edit',
}

export function labelOf(cmd: Command): string {
  return cmd.type === 'batch' ? cmd.label : LABELS[cmd.type]
}
