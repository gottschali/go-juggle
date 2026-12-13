import { drawnIcon } from './drawnIcon'

/**
 * A Swiss army knife, in Phosphor's drawing style, for what Phosphor has no
 * icon of: the siteswap tools, "the Swiss army knife for siteswaps". Takes the
 * props of a Phosphor icon (`size`, `color`, `weight`, `mirrored`), so it
 * stands in for one wherever an `Icon` is wanted (`SiteswapToolsIcon`).
 */
export const PocketKnifeIcon = drawnIcon('PocketKnifeIcon', (color) => (
  <>
    {/* The handle, with the pivot the tools fold out of. */}
    <rect x="32" y="136" width="192" height="72" rx="28" />
    <circle cx="68" cy="172" r="4" fill={color} />
    {/* The blade, open. */}
    <path d="M72 136 V56 C72 44 84 40 92 50 C128 90 148 112 160 136" />
    {/* A screwdriver, open. */}
    <path d="M196 136 V76 M178 76 H214" />
  </>
))
