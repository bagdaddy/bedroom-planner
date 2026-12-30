// Writing ISO 10303-21 (STEP) files, the text format of IFC: values, strings and GlobalIds.

const GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$'

/** 32-bit FNV-1a with a seed. */
function fnv(text: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  // final avalanche so close inputs differ in every bit
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  return h >>> 0
}

/** A 22-character IFC GlobalId derived from a key: the same key always gives the same id. */
export function ifcGuid(key: string): string {
  let n = 0n
  for (const seed of [0x9e3779b9, 0x7f4a7c15, 0x94d049bb, 0x2545f491]) n = (n << 32n) | BigInt(fnv(key, seed))
  let out = ''
  for (let i = 0; i < 22; i++) {
    out = GUID_CHARS[Number(n & 63n)]! + out
    n >>= 6n
  }
  return out
}

/** A STEP string literal: quotes doubled, backslashes escaped, non-ASCII as \X2\…\X0\ or \X4\…\X0\. */
export function stepString(text: string): string {
  let out = ''
  let wide: string[] = []
  const flush = () => {
    if (wide.length === 0) return
    const big = wide.some((h) => h.length > 4)
    out += big ? `\\X4\\${wide.map((h) => h.padStart(8, '0')).join('')}\\X0\\` : `\\X2\\${wide.map((h) => h.padStart(4, '0')).join('')}\\X0\\`
    wide = []
  }
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    if (code >= 0x20 && code <= 0x7e) {
      flush()
      out += ch === "'" ? "''" : ch === '\\' ? '\\\\' : ch
    } else {
      const hex = code.toString(16).toUpperCase()
      if (wide.length > 0 && (hex.length > 4) !== wide.some((h) => h.length > 4)) flush()
      wide.push(hex)
    }
  }
  flush()
  return `'${out}'`
}

/** A STEP real: always with a decimal point, rounded to a micrometre-of-a-millimetre. */
export function real(v: number): string {
  const r = Math.round(v * 1e6) / 1e6
  const s = String(r === 0 ? 0 : r)
  return s.includes('.') ? s : `${s}.`
}

export type Ref = `#${number}`

/** Collects entity lines and hands out their references. */
export class StepWriter {
  private readonly lines: string[] = []

  add(type: string, ...args: string[]): Ref {
    this.lines.push(`#${this.lines.length + 1}=${type}(${args.join(',')});`)
    return `#${this.lines.length}`
  }

  file(name: string, timestamp: string, schema: string): string {
    return [
      'ISO-10303-21;',
      'HEADER;',
      "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
      `FILE_NAME(${stepString(name)},${stepString(timestamp)},(''),(''),'Designi','Designi','');`,
      `FILE_SCHEMA(('${schema}'));`,
      'ENDSEC;',
      'DATA;',
      ...this.lines,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n')
  }
}

export const list = (items: readonly string[]) => `(${items.join(',')})`
export const enumOf = (v: string) => `.${v}.`
export const NONE = '$'
