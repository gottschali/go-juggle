import { useMemo, useState } from 'react'
import { Text, TextInput } from '@mantine/core'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { allThrows, beatValues } from '../lib/beatValues'
import { checkPattern } from '../lib/patternCheck'
import { parseVanillaThrows } from '../lib/siteswapNotation'
import { useTranslation } from 'react-i18next'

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
      <TextInput
        label={t('video.thePatternYouJuggled', 'The pattern you juggled')}
        description={t(
          'video.aSiteswapSuchAs531Or441ToCompareTheClip',
          'A siteswap such as 531 or 441, to compare the clip against',
        )}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        error={
          text.trim() && !pattern ? t('shared.invalidSiteswap', 'Invalid siteswap.') : undefined
        }
        w={260}
      />
      {check && (
        <Text size="sm" mt="xs">
          {check.missed > 0
            ? t(
                'video.patternCheckWithMissedThrows',
                '{{matched}} of {{compared}} throws match the pattern. It has {{patternBalls}} balls, and {{missed}} throws were not seen. The clip shows {{clipBalls}} balls.',
                {
                  matched: check.matched,
                  compared: check.compared,
                  patternBalls: Number.isInteger(check.balls)
                    ? check.balls
                    : check.balls.toFixed(1),
                  missed: check.missed,
                  clipBalls: analysis.balls,
                },
              )
            : t(
                'video.patternCheckMatchedThrows',
                '{{matched}} of {{compared}} throws match the pattern. It has {{patternBalls}} balls, and the clip shows {{clipBalls}} balls.',
                {
                  matched: check.matched,
                  compared: check.compared,
                  patternBalls: Number.isInteger(check.balls)
                    ? check.balls
                    : check.balls.toFixed(1),
                  clipBalls: analysis.balls,
                },
              )}
          {check.mismatches.length > 0 && (
            <Text span c="dimmed">
              {' '}
              {t('video.patternMismatches', 'Different throws on beats {{mismatches}}{{more}}.', {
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
