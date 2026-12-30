// CAD coordinates. The plan is stored y-down (as drawn on screen); DXF and IFC are y-up, so y is
// negated on the way out. Every exporter goes through here, so no file comes out mirrored.
import type { Vec } from '../geometry/vec'

export function toCad(p: Vec): Vec {
  return { x: p.x, y: -p.y }
}

/** A file name from the project and floor names: letters, digits and dashes. */
export function fileStem(...parts: string[]): string {
  return parts
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'plan'
}
