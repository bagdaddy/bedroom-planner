// Ids are made here, in the client, and passed into commands (shared never generates ids).
export type IdKind = 'c' | 'w' | 'o' | 'f' | 'm' | 'p'

export function newId(kind: IdKind): string {
  return `${kind}-${crypto.randomUUID().slice(0, 8)}`
}
