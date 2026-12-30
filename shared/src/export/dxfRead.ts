// A minimal DXF reader for tests: group-code pairs into entities with their layer and points.
// Only what the export tests check; the strict check of the whole file is the ezdxf oracle.

export type DxfEntity = { type: string; layer: string; codes: Map<number, string[]> }

function pairs(text: string): [number, string][] {
  const lines = text.split(/\r?\n/)
  const out: [number, string][] = []
  for (let i = 0; i + 1 < lines.length; i += 2) out.push([Number(lines[i]!.trim()), lines[i + 1]!.trim()])
  return out
}

export function headerVar(text: string, name: string): string | null {
  const ps = pairs(text)
  const i = ps.findIndex(([c, v]) => c === 9 && v === name)
  return i < 0 ? null : ps[i + 1]![1]
}

/** Entities of the ENTITIES section. */
export function entities(text: string): DxfEntity[] {
  const ps = pairs(text)
  const start = ps.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && ps[i - 1]?.[1] === 'SECTION')
  const out: DxfEntity[] = []
  let cur: DxfEntity | null = null
  for (let i = start + 1; i < ps.length; i++) {
    const [c, v] = ps[i]!
    if (c === 0) {
      if (cur) out.push(cur)
      if (v === 'ENDSEC') break
      cur = { type: v, layer: '', codes: new Map() }
      continue
    }
    if (!cur) continue
    if (c === 8) cur.layer = v
    cur.codes.set(c, [...(cur.codes.get(c) ?? []), v])
  }
  return out
}

export const num = (e: DxfEntity, code: number, i = 0): number => Number(e.codes.get(code)?.[i])

export function layerNames(text: string): string[] {
  const ps = pairs(text)
  const out: string[] = []
  for (let i = 0; i < ps.length - 1; i++) if (ps[i]![0] === 0 && ps[i]![1] === 'LAYER') {
    for (let j = i + 1; j < ps.length && ps[j]![0] !== 0; j++) if (ps[j]![0] === 2) out.push(ps[j]![1])
  }
  return out
}
