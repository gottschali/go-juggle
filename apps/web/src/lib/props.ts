// The kinds of juggling prop, and which of them a prop picker offers first.

/** A kind of juggling prop, in the order a picker offers them to a new user. */
export const propKinds = [
  'balls',
  'clubs',
  'rings',
  'diabolo',
  'poi',
  'hoop',
  'bounce',
  'plates',
  'other',
] as const

export type PropKind = (typeof propKinds)[number]

/** Each prop's name, as a tooltip or a menu item says it. */
export const propLabels: Record<PropKind, string> = {
  balls: 'Balls',
  clubs: 'Clubs',
  rings: 'Rings',
  diabolo: 'Diabolo',
  poi: 'Poi',
  hoop: 'Hoop',
  bounce: 'Bounce',
  plates: 'Plates',
  other: 'Miscellaneous',
}

/**
 * The prop a log counts as: its own, else its trick's, else none
 * (doc/adr/0014). The server's practice_reading view reads it the same way.
 */
export const countedProp = (
  logProp: PropKind | null | undefined,
  trickProp: PropKind | null | undefined,
): PropKind | null => logProp ?? trickProp ?? null

/** How often each prop was picked, in this browser. A prop never picked is missing. */
export type PropUsage = Partial<Record<PropKind, number>>

/** The usage in a stored value, or none for a missing or malformed one. */
export function parsePropUsage(value: unknown): PropUsage {
  if (typeof value !== 'object' || value === null) return {}
  const usage: PropUsage = {}
  for (const kind of propKinds) {
    const count = (value as Record<string, unknown>)[kind]
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) usage[kind] = count
  }
  return usage
}

/** The usage once kind is picked once more. */
export function withPick(usage: PropUsage, kind: PropKind): PropUsage {
  return { ...usage, [kind]: (usage[kind] ?? 0) + 1 }
}

/**
 * Every prop: the juggler's own (`mine`, from their profile) first in
 * their order, then the most picked. Ties keep `propKinds`' order, so
 * before anything is picked the order starts with balls and clubs.
 */
export function rankProps(usage: PropUsage, mine: readonly PropKind[] = []): PropKind[] {
  const rest = propKinds
    .filter((kind) => !mine.includes(kind))
    .sort((a, b) => (usage[b] ?? 0) - (usage[a] ?? 0))
  return [...mine, ...rest]
}

/**
 * The props a picker shows up front: the first `slots` of ranked, with
 * selected among them. A selected prop from further down takes the last
 * place, pushing that prop out to the overflow.
 */
export function shownProps(
  ranked: readonly PropKind[],
  slots: number,
  selected: PropKind | null,
): PropKind[] {
  const shown = ranked.slice(0, slots)
  if (selected === null || shown.includes(selected)) return shown
  return [...shown.slice(0, slots - 1), selected]
}
