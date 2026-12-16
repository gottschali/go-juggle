/**
 * Other juggling sites that take a siteswap in their address: animators,
 * the records database and the wiki. The info page's "Open in" menu lists
 * them (OpenPatternIn), each opened on the pattern at hand.
 */
import type { PatternFeature } from './patternFeatures'
import i18next from 'i18next'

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
    get description() {
      return i18next.t('shared.animationMadeForPassing', 'Animation, made for passing')
    },
    href: (p, jugglers) => `https://www.passist.org/siteswap/${enc(p)}?jugglers=${jugglers}`,
  },
  {
    id: 'jugglinglab',
    get name() {
      return i18next.t('shared.jugglingLab', 'Juggling Lab')
    },
    get description() {
      return i18next.t('shared.animationOfAnySiteswap', 'Animation of any siteswap')
    },
    // Its own notation has no polyrhythms: documented at jugglinglab.org/html/animinfo.html.
    supports: ['sync', 'multiplex', 'passing'],
    href: (p) => `https://jugglinglab.org/anim?pattern=${enc(p)}`,
  },
  {
    id: 'juggling-records',
    get name() {
      return i18next.t('shared.jugglingRecords', 'Juggling Records')
    },
    get description() {
      return i18next.t('shared.recordsForThePattern', 'Records for the pattern')
    },
    href: (p) => `https://www.juggling-records.com/search?keywords=${enc(p)}`,
  },
  {
    id: 'juggle-wiki',
    get name() {
      return i18next.t('shared.juggleWiki', 'Juggle Wiki')
    },
    get description() {
      return i18next.t('shared.wikiPagesNamingThePattern', 'Wiki pages naming the pattern')
    },
    href: (p) => `https://juggle.fandom.com/wiki/Special:Search?query=${enc(p)}`,
  },
]
