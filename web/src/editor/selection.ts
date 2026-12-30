// What a selected id refers to, and the command that deletes it.
import { deriveRooms, type Command, type Corner, type Floor, type Opening, type Project, type Room, type Wall } from '@designi/shared'

export type Selected =
  | { kind: 'corner'; corner: Corner }
  | { kind: 'wall'; wall: Wall }
  | { kind: 'opening'; opening: Opening; wall: Wall }
  | { kind: 'room'; room: Room; floor: Floor }
  | null

export function findSelected(project: Project, id: string): Selected {
  for (const f of project.floors) {
    const corner = f.corners.find((c) => c.id === id)
    if (corner) return { kind: 'corner', corner }
    for (const wall of f.walls) {
      if (wall.id === id) return { kind: 'wall', wall }
      const opening = wall.openings.find((o) => o.id === id)
      if (opening) return { kind: 'opening', opening, wall }
    }
    if (id.startsWith('r-')) {
      const room = deriveRooms(f).find((r) => r.id === id)
      if (room) return { kind: 'room', room, floor: f }
    }
  }
  return null
}

export function deleteCommandFor(project: Project, id: string): Command | null {
  const s = findSelected(project, id)
  if (!s) return null
  switch (s.kind) {
    case 'corner':
      return { type: 'deleteCorner', cornerId: s.corner.id }
    case 'wall':
      return { type: 'deleteWall', wallId: s.wall.id }
    case 'opening':
      return { type: 'deleteOpening', openingId: s.opening.id }
    case 'room':
      // rooms are derived from walls; delete walls to remove one
      return null
  }
}
