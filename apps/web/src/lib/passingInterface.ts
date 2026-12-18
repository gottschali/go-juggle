/**
 * A four-handed passing interface (pkg/siteswap/passing_interface.go): for
 * each beat of one juggler, whether the prop arriving there is a pass (p), a
 * self (s), or, in one asked of the generator, either (?). Patterns of the
 * same interface, up to rotation, are compatible: either juggler can switch
 * between them. Only an odd period has one.
 */
export type InterfaceBeat = 'p' | 's' | '?'

/** The longest interface the generator takes: its longest period in the browser. */
export const MAX_INTERFACE_LENGTH = 11

/** Reads an interface written a symbol per beat; null when it isn't one. */
export function parsePassingInterface(text: string): InterfaceBeat[] | null {
  const beats = [...text.toLowerCase()]
  if (beats.length === 0 || beats.length % 2 === 0 || beats.length > MAX_INTERFACE_LENGTH) {
    return null
  }
  return beats.every((b) => b === 'p' || b === 's' || b === '?') ? (beats as InterfaceBeat[]) : null
}

/** An interface as it reads on the page: PSS for the 3-count. */
export const formatPassingInterface = (iface: string) => iface.toUpperCase()

/**
 * Whether a pattern reads as passing, so its interface is worth showing.
 * Any odd-period pattern has one, but only a pattern with both passes (odd
 * throws) and selves (even ones), and clubs enough for two jugglers (5 or
 * more), is likely meant for passing: 531 is not, 966 is.
 */
export function looksLikePassing(info: { passing_interface?: string; props?: number }): boolean {
  const iface = info.passing_interface ?? ''
  return iface.includes('p') && iface.includes('s') && (info.props ?? 0) >= 5
}

/**
 * Whether a pattern is written for several jugglers, in passing or Prechac
 * notation, rather than one that may be juggled solo too, like 966.
 */
export const isPassingNotation = (info: { flags?: { Passing?: boolean; Prechac?: boolean } }) =>
  Boolean(info.flags?.Passing || info.flags?.Prechac)

/**
 * How many props each juggler has on average, which a passing pattern can
 * make a fraction: 3.5 for 7 between two, 2.33 for 7 among three.
 */
export const propsPerJuggler = (props: number, jugglers: number) =>
  String(Math.round((props / jugglers) * 100) / 100)

/**
 * The generator, searching the patterns compatible with an interface, up to
 * the API's default top height, twice the props less one (13 for 7 clubs):
 * the generator page's own default, 8, would leave out the 9 in 966.
 */
export const compatiblePatternsHref = (iface: string, props: number) =>
  `/apps/generator?props=${props}&height=0-${Math.min(2 * props - 1, 20)}` +
  `&passing=${iface}&period=${iface.length}-${iface.length}`
