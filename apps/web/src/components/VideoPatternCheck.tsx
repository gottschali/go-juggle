import { useMemo, useState } from 'react'
import { Text, TextInput } from '@mantine/core'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { allThrows, beatValues } from '../lib/beatValues'
import { checkPattern } from '../lib/patternCheck'
import { parseVanillaThrows } from '../lib/siteswapNotation'

/**
 * Asks which pattern was juggled and says how far the clip agrees with it:
 * the beats where the tracker read another value, and the throws it missed.
 * Vanilla siteswaps only.
 */
export function VideoPatternCheck({ analysis }: { analysis: Analysis }) {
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
        label="The pattern you juggled"
        description="A siteswap such as 531 or 441, to compare the clip against"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        error={text.trim() && !pattern ? 'Only digits and letters, like 97531' : undefined}
        w={260}
      />
      {check && (
        <Text size="sm" mt="xs">
          {check.matched} of the {check.compared} throws read are the pattern&apos;s
          {check.missed > 0 ? `, and ${check.missed} it has that were not seen` : ''}.{' '}
          {Number.isInteger(check.balls) ? `${check.balls}` : check.balls.toFixed(1)} balls for the
          pattern, {analysis.balls} found.
          {check.mismatches.length > 0 && (
            <Text span c="dimmed">
              {' '}
              Off on beats{' '}
              {check.mismatches
                .slice(0, 8)
                .map((m) => `${m.beat} (${m.seen || 'none'}, not ${m.expected})`)
                .join(', ')}
              {check.mismatches.length > 8 ? ', and more' : ''}.
            </Text>
          )}
        </Text>
      )}
    </div>
  )
}
