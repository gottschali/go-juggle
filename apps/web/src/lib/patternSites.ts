/**
 * Other juggling sites that take a siteswap in their address: animators,
 * the records database and the wiki. The info page's "Open in" menu lists
 * them (OpenPatternIn), each opened on the pattern at hand.
 */
import type { PatternFeature } from './patternFeatures'

export interface PatternSite {
  id: string
  name: string
  /** What the site shows for the pattern, in a few words. */
  description: string
  /**
   * The kinds of notation beyond plain async patterns it handles; the "Open in"
   * menu greys the site out for others. Left out for a site that takes any
   * text (a search) or whose reach is not known.
   */
  supports?: PatternFeature[]
  href: (pattern: string, jugglers: number) => string
}

const enc = encodeURIComponent

export const PATTERN_SITES: PatternSite[] = [
  {
    id: 'passist',
    name: 'passist',
    description: 'Animation, made for passing',
    href: (p, jugglers) => `https://www.passist.org/siteswap/${enc(p)}?jugglers=${jugglers}`,
  },
  {
    id: 'jugglinglab',
    name: 'Juggling Lab',
    description: 'Animation of any siteswap',
    // Its own notation has no polyrhythms: documented at jugglinglab.org/html/animinfo.html.
    supports: ['sync', 'multiplex', 'passing'],
    href: (p) => `https://jugglinglab.org/anim?pattern=${enc(p)}`,
  },
  {
    id: 'juggling-records',
    name: 'Juggling Records',
    description: 'Records for the pattern',
    href: (p) => `https://www.juggling-records.com/search?keywords=${enc(p)}`,
  },
  {
    id: 'juggle-wiki',
    name: 'Juggle Wiki',
    description: 'Wiki pages naming the pattern',
    href: (p) => `https://juggle.fandom.com/wiki/Special:Search?query=${enc(p)}`,
  },
]
