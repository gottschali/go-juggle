import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { fetchSiteswapInfo } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
import { looksLikeSiteswap } from '../lib/siteswapDetect'

export interface DetectedSiteswap {
  /** The analysed pattern when text is a valid siteswap, else null. */
  info: SiteswapInfo | null
  /** False while the text is still being debounced or validated. */
  settled: boolean
}

/**
 * Whether text spells a valid siteswap, analysed. Debounced, and shares
 * the 'siteswap-info' cache with the rest of the app, so typing into a
 * field only validates once the user pauses.
 */
export function useDetectedSiteswap(text: string, delay = 250): DetectedSiteswap {
  const trimmed = text.trim()
  const [debounced] = useDebouncedValue(trimmed, delay)
  const candidate = looksLikeSiteswap(debounced) ? debounced : ''
  const query = useQuery({
    queryKey: ['siteswap-info', candidate],
    queryFn: () => fetchSiteswapInfo(candidate),
    enabled: candidate !== '',
    staleTime: Infinity,
  })
  if (!looksLikeSiteswap(trimmed)) return { info: null, settled: true }
  if (debounced !== trimmed || !query.data) return { info: null, settled: false }
  return { info: query.data.valid ? query.data : null, settled: true }
}
