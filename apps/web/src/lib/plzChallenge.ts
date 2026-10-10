// The PLZ Challenge: juggling every Swiss postal code that is a siteswap,
// in that place. See siteswapChallenge for how a challenge is kept.

import type { ChallengeEntry, ChallengeSpec } from './siteswapChallenge'
import type { PlzEntry } from './plzData'

export const PLZ_CHALLENGE: ChallengeSpec = {
  name: 'PLZ Challenge',
  description:
    'Juggle every Swiss postal code that is a valid siteswap, in its town. Tick each goal off by hand once you have.',
  goalPrefix: 'PLZ Challenge',
}

export const plzChallengeEntry = (entry: PlzEntry): ChallengeEntry => ({
  key: entry.plz,
  pattern: entry.siteswap,
  place: entry.town,
})
