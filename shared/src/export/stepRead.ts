// A minimal STEP reader for tests: entity lines into type and raw arguments, with reference lookup.

export type StepEntity = { id: string; type: string; args: string }

export function stepEntities(text: string): Map<string, StepEntity> {
  const out = new Map<string, StepEntity>()
  for (const m of text.matchAll(/^(#\d+)=([A-Z0-9]+)\((.*)\);$/gm)) out.set(m[1]!, { id: m[1]!, type: m[2]!, args: m[3]! })
  return out
}

/** Top-level arguments, split on commas outside parentheses and strings. */
export function args(e: StepEntity): string[] {
  const out: string[] = []
  let depth = 0
  let quoted = false
  let cur = ''
  for (let i = 0; i < e.args.length; i++) {
    const ch = e.args[i]!
    if (ch === "'") quoted = !quoted
    if (!quoted && ch === '(') depth++
    if (!quoted && ch === ')') depth--
    if (!quoted && depth === 0 && ch === ',') {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

export const refsIn = (s: string): string[] => [...s.matchAll(/#\d+/g)].map((m) => m[0])

export function ofType(es: Map<string, StepEntity>, type: string): StepEntity[] {
  return [...es.values()].filter((e) => e.type === type)
}
