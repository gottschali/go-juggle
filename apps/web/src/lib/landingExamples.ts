import type { Activity, DayActivity, SiteswapInfo } from '../api/types'

/*
 * The landing page's examples, written out rather than computed: the page
 * shows what the tools do without loading them, so a first visit fetches
 * neither the wasm module nor any tool's code. The siteswap results are
 * the Go service's own output (GetSiteswapInfo), copied here; every example
 * uses 531, as the tools' own defaults do.
 */

/** The example pattern every preview shows. */
export const examplePattern = '531'

/** Its throw heights, for the animation, which then needs no parser. */
export const exampleHeights = [5, 3, 1]

/** Siteswap Info's result for 531. */
export const exampleInfo: SiteswapInfo = {
  notation: '531',
  name: '',
  valid: true,
  props: 3,
  jugglers: 1,
  period: 3,
  max_height: 5,
  is_prime: true,
  is_excited: false,
  states: ['111', '11001', '1011'],
  normalized: '531',
  is_normalized: true,
  composition: ['531'],
  site_orbits: ['51', '3'],
  span: 6,
  full_period: 6,
  multiplex: 1,
  inverse: '531',
  dual: '531',
  catches_per_period: 3,
  difficulty: 2,
}

/** A few 3-ball patterns the generator finds, with the throws into and out of an excited one. */
export const exampleGenerated: { notation: string; entry?: string; exit?: string }[] = [
  { notation: '3' },
  { notation: '441' },
  { notation: '51', entry: '4', exit: '2' },
  { notation: '531' },
  { notation: '5511' },
]

/** The generator's settings that find them (and more): 3 balls, throws up to 5. */
export const exampleGeneratorHref = '/apps/generator?props=3&height=0-5&period=1-4'

const DAY_MS = 86_400_000

/**
 * A made-up year of practice for the activity preview: a few sessions a
 * week, more often lately, the way a new habit looks. Deterministic, so the
 * picture does not change between visits.
 */
export function exampleActivity(end: Date): Activity {
  const days: DayActivity[] = []
  for (let ago = 180; ago >= 0; ago--) {
    // More practice the more recent; a pseudo-random skip otherwise.
    const chance = ago < 45 ? 0.75 : ago < 100 ? 0.45 : 0.2
    if (((ago * 7919) % 100) / 100 >= chance) continue
    const minutes = 10 + ((ago * 37) % 50)
    days.push({
      date: new Date(end.getTime() - ago * DAY_MS).toLocaleDateString('sv'),
      logs: Math.max(1, Math.round(minutes / 6)),
      sessions: 1,
      seconds: minutes * 60,
    })
  }
  return { days, achievements: [], streak: { current: 5, longest: 12, practicedToday: true } }
}
