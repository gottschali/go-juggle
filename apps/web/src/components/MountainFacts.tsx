import { Trans } from 'react-i18next'
import type { MountainEntry } from '../lib/mountainData'
import { SiteswapLink } from './SiteswapLink'

/**
 * "1234 m, 3 balls", or "1234 m (normalized 1243), 3 balls" when the height
 * is not the siteswap's normal form: the same line in the list and on the map.
 */
export function MountainFacts({ entry }: { entry: MountainEntry }) {
  return entry.siteswap !== entry.height ? (
    <Trans
      i18nKey="plz.heightMNormalized"
      values={{ height: entry.height, siteswap: entry.siteswap, balls: entry.balls }}
      components={{
        height: <SiteswapLink pattern={entry.height} />,
        normalized: <SiteswapLink pattern={entry.siteswap} />,
      }}
    />
  ) : (
    <Trans
      i18nKey="plz.heightMBalls"
      values={{ height: entry.height, balls: entry.balls }}
      components={{ height: <SiteswapLink pattern={entry.height} /> }}
    />
  )
}
