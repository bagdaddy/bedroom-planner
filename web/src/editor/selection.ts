// What a selected id refers to, and the command that deletes it.
import type { Command, Corner, Opening, Project, Wall } from '@designi/shared'

export type Selected =
  | { kind: 'corner'; corner: Corner }
  | { kind: 'wall'; wall: Wall }
  | { kind: 'opening'; opening: Opening; wall: Wall }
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
  }
}
