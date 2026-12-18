import { useMemo, useState } from 'react'
import { Text } from '@mantine/core'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { allThrows, beatValues } from '../lib/beatValues'
import { checkPattern } from '../lib/patternCheck'
import { parseVanillaThrows } from '../lib/siteswapNotation'
import { useTranslation } from 'react-i18next'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
import { SiteswapPatternInput } from './SiteswapPatternInput'

// Vanilla, one character a throw; the clip's prop count is feedback, not a filter.
const videoConstraints: SiteswapConstraints = { supports: [], height: '-24' }

/**
 * Asks which pattern was juggled and says how far the clip agrees with it:
 * the beats where the tracker read another value, and the throws it missed.
 * Vanilla siteswaps only.
 */
export function VideoPatternCheck({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const pattern = useMemo(() => parseVanillaThrows(text), [text])
  const { first, values } = useMemo(() => beatValues(allThrows(analysis)), [analysis])
  const check = useMemo(
    () => (pattern && values.length > 0 ? checkPattern(values, first, pattern) : undefined),
    [pattern, first, values],
  )
  return (
    <div>
      <SiteswapPatternInput
        label={t('video.check.patternJuggled')}
        value={text}
        onChange={setText}
        constraints={videoConstraints}
        inputProps={{
          description: t('video.check.siteswap531441'),
          w: 260,
          error: text.trim() && !pattern ? t('common.invalidSiteswap') : undefined,
        }}
      />
      {check && (
        <Text size="sm" mt="xs">
          {check.missed > 0
            ? t('video.check.matchedComparedThrowsMatch', {
                matched: check.matched,
                compared: check.compared,
                patternBalls: Number.isInteger(check.balls) ? check.balls : check.balls.toFixed(1),
                missed: check.missed,
                clipBalls: analysis.balls,
              })
            : t('video.check.matchedComparedThrows', {
                matched: check.matched,
                compared: check.compared,
                patternBalls: Number.isInteger(check.balls) ? check.balls : check.balls.toFixed(1),
                clipBalls: analysis.balls,
              })}
          {check.mismatches.length > 0 && (
            <Text span c="dimmed">
              {' '}
              {t('video.check.differentThrowsBeats', {
                mismatches: check.mismatches
                  .slice(0, 8)
                  .map((m) => `${m.beat} (${m.seen || 'none'}, not ${m.expected})`)
                  .join(', '),
                more: check.mismatches.length > 8 ? ', and more' : '',
              })}
            </Text>
          )}
        </Text>
      )}
    </div>
  )
}
