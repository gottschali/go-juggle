import { describe, expect, it } from 'vitest'
import { adminQueries } from './admin'
import { announcementQueries } from './announcements'
import { authQueries } from './auth'
import { pushQueries } from './push'
import { criterionQueries } from './criteria'
import { goalQueries } from './goals'
import { listQueries } from './lists'
import { planQueries } from './plans'
import { practiceQueries } from './practice'
import { profileQueries } from './profile'
import { reviewQueries } from './reviews'
import { settingsQueries } from './settings'
import { siteswapQueries } from './siteswap'
import { statsQueries } from './stats'
import { tagQueries } from './tags'
import { templateQueries } from './templates'
import { ALL_TRICKS_LIMIT, trickQueries } from './tricks'
import { triviaQueries } from './trivia'

/**
 * These check the one property the factories exist for: every read in a
 * domain sits under that domain's root key, so `invalidateQueries({ queryKey:
 * xQueries.all() })` reaches all of them and nobody has to keep a list of
 * keys in their head. A key that drifts out of its subtree would otherwise
 * fail silently, as stale UI rather than an error.
 */

const ID = '01890a5d-0000-7000-8000-000000000000'
const OTHER = '01890a5d-0000-7000-8000-000000000001'

/** Every queryKey a factory can produce, with the arguments it takes. */
const domains = {
  admin: [
    adminQueries.all(),
    adminQueries.stats(),
    adminQueries.users('ali'),
    adminQueries.feedback(false),
    adminQueries.announcements(),
  ],
  announcements: [announcementQueries.all(), announcementQueries.live()],
  auth: [authQueries.all(), authQueries.me(), authQueries.passkeys()],
  push: [pushQueries.all(), pushQueries.key()],
  criteria: [
    criterionQueries.all(),
    criterionQueries.list(),
    criterionQueries.forTrick(ID),
    criterionQueries.suggestion(ID),
    criterionQueries.suggestion(ID, 'left'),
  ],
  goals: [goalQueries.all(), goalQueries.list(), goalQueries.forTrick(ID)],
  lists: [
    listQueries.all(),
    listQueries.list(),
    listQueries.detail(ID),
    listQueries.entries(ID),
    listQueries.discover({ sort: 'popular', limit: 10, offset: 0 }),
  ],
  plans: [
    planQueries.all(),
    planQueries.list(),
    planQueries.upNext(),
    planQueries.entries(ID),
    planQueries.pyramidRuns(ID),
  ],
  practice: [
    practiceQueries.all(),
    practiceQueries.sessions(),
    practiceQueries.sessionLogs(ID),
    practiceQueries.allLogs(),
    practiceQueries.logPage(1, 50),
    practiceQueries.logsBefore('2026-10-20T00:00:00Z', 50),
  ],
  profile: [
    profileQueries.all(),
    profileQueries.settings(),
    profileQueries.highlights(),
    profileQueries.public('juggler'),
    profileQueries.map(),
    profileQueries.announcements(ID),
  ],
  reviews: [reviewQueries.all(), reviewQueries.due(10), reviewQueries.forTrick(ID)],
  settings: [settingsQueries.all(), settingsQueries.current()],
  siteswap: [
    siteswapQueries.all(),
    siteswapQueries.info('531'),
    siteswapQueries.diagram(3, 5),
    siteswapQueries.diagramGrid(3, 5),
    siteswapQueries.diagramPath('531', 5),
    siteswapQueries.graph(3, 5, 1),
    siteswapQueries.patternGraph('531'),
    siteswapQueries.swapSites('531', 0, 1),
    siteswapQueries.ladder('531', 'full'),
    siteswapQueries.ladderText('531', 'period', { hands: 2 }),
  ],
  stats: [
    statsQueries.all(),
    statsQueries.summary(),
    statsQueries.activity(new Date(), new Date()),
    statsQueries.allActivity(),
  ],
  tags: [tagQueries.all(), tagQueries.list(), tagQueries.assignments(), tagQueries.forTrick(ID)],
  templates: [
    templateQueries.all(),
    templateQueries.list(),
    templateQueries.detail(ID),
    templateQueries.entries(ID),
  ],
  tricks: [
    trickQueries.all(),
    trickQueries.records(ID),
    trickQueries.list(),
    trickQueries.readable(),
    trickQueries.allForTrick(ID),
    trickQueries.detail(ID),
    trickQueries.links(ID),
    trickQueries.references(ID),
    trickQueries.note(ID),
    trickQueries.lists(ID),
    trickQueries.logs(ID),
    trickQueries.stats(ID),
    trickQueries.pattern(ID),
    trickQueries.samePattern('531'),
    trickQueries.duplicates(),
    trickQueries.graph('owned'),
    trickQueries.leastRecent(ALL_TRICKS_LIMIT),
    trickQueries.allLeastRecent(),
  ],
  trivia: [triviaQueries.all(), triviaQueries.forPattern('531')],
} as const

/** A factory entry is either a bare key or a queryOptions object. */
const keyOf = (entry: unknown): readonly unknown[] =>
  Array.isArray(entry) ? entry : (entry as { queryKey: readonly unknown[] }).queryKey

const covers = (prefix: readonly unknown[], key: readonly unknown[]) =>
  prefix.every((part, i) => Object.is(part, key[i]))

describe('the query key factories', () => {
  for (const [domain, entries] of Object.entries(domains)) {
    it(`keeps every ${domain} key under one root`, () => {
      const root = keyOf(entries[0])
      for (const entry of entries) {
        expect(covers(root, keyOf(entry)), `${domain}: ${JSON.stringify(keyOf(entry))}`).toBe(true)
      }
    })
  }

  it('gives the two roots that are not domain-shaped a key of their own', () => {
    // 'me' and 'settings' are single documents, so their root is the key.
    expect(authQueries.me().queryKey).toEqual(authQueries.all())
    expect(settingsQueries.current().queryKey).toEqual(settingsQueries.all())
  })

  it('does not let two domains share a root', () => {
    const roots = Object.values(domains).map((entries) => JSON.stringify(keyOf(entries[0])))
    expect(new Set(roots).size).toBe(roots.length)
  })

  it('separates the keys that differ only in their arguments', () => {
    expect(trickQueries.detail(ID)).not.toEqual(trickQueries.detail(OTHER))
    expect(trickQueries.leastRecent(3, true).queryKey).not.toEqual(
      trickQueries.leastRecent(3).queryKey,
    )
    expect(
      statsQueries.activity(new Date('2026-01-01'), new Date('2026-10-20')).queryKey,
    ).not.toEqual(statsQueries.activity(new Date('2026-10-20'), new Date('2026-10-20')).queryKey)
  })

  /**
   * The splits this refactor closed (#219): each pair used to be two cache
   * entries under unrelated keys, which most call sites invalidated only one
   * of. One invalidation has to reach both now.
   */
  it('covers the formerly split keys with one invalidation', () => {
    // 'tricks' / 'tricks-readable' / 'tricks-least-recent' / 'least-recent'
    for (const options of [
      trickQueries.list(),
      trickQueries.readable(),
      trickQueries.leastRecent(3, true),
    ]) {
      expect(covers(trickQueries.all(), options.queryKey)).toBe(true)
    }
    // the suggestions panel's three and the pickers' full list
    expect(covers(trickQueries.allLeastRecent(), trickQueries.leastRecent(500).queryKey)).toBe(true)
    expect(covers(trickQueries.allLeastRecent(), trickQueries.leastRecent(3, true).queryKey)).toBe(
      true,
    )
    // 'lists' / 'list' / 'list-entries' / 'lists-discover'
    for (const options of [listQueries.list(), listQueries.detail(ID), listQueries.entries(ID)]) {
      expect(covers(listQueries.all(), options.queryKey)).toBe(true)
    }
    // 'tags' / 'trick-tags' / 'tag-assignments'
    for (const options of [tagQueries.list(), tagQueries.assignments(), tagQueries.forTrick(ID)]) {
      expect(covers(tagQueries.all(), options.queryKey)).toBe(true)
    }
    // 'practice-plans' / 'plan-entries'
    expect(covers(planQueries.all(), planQueries.entries(ID).queryKey)).toBe(true)
    // 'reviews-due' / 'trick-review'
    expect(covers(reviewQueries.all(), reviewQueries.due(10).queryKey)).toBe(true)
    expect(covers(reviewQueries.all(), reviewQueries.forTrick(ID).queryKey)).toBe(true)
  })

  it("reaches one trick's whole subtree from its id", () => {
    for (const options of [
      trickQueries.detail(ID),
      trickQueries.links(ID),
      trickQueries.references(ID),
      trickQueries.note(ID),
      trickQueries.lists(ID),
      trickQueries.logs(ID),
      trickQueries.stats(ID),
      trickQueries.pattern(ID),
    ]) {
      expect(covers(trickQueries.allForTrick(ID), options.queryKey)).toBe(true)
      expect(covers(trickQueries.allForTrick(OTHER), options.queryKey)).toBe(false)
    }
  })
})
