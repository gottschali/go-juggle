import { Anchor, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { useMemo, useState } from 'react'
import { vanillaSiteswapToJif } from '../lib/jif'
import { PassistWidget } from './PassistWidget'
import classes from './AnimatorSlot.module.css'

interface AnimatorSlotProps {
  /** Normalized siteswap notation to animate. */
  pattern: string
  /** Ball count (SiteswapInfo.props), used to build the passist JIF. */
  propCount: number
}

const feedbackUrl = (pattern: string) => {
  const url = new URL('https://github.com/gottschali/go-juggle/issues/new')
  url.searchParams.set('title', `Animator feedback: ${pattern}`)
  url.searchParams.set('body', 'What looks wrong:\n')
  return url.toString()
}

type Backend = 'passist' | 'jugglinglab'

const BACKEND_OPTIONS: { label: string; value: Backend }[] = [
  { label: 'passist', value: 'passist' },
  { label: 'Juggling Lab', value: 'jugglinglab' },
]

/**
 * M0 fallback: embeds third-party animators until @gojuggle/animator-* ships
 * (see docs/ANIMATOR_WORKPLAN.md). Swap for <PatternAnimator> behind a flag
 * at M5 -- it'll join this switcher as another backend during the transition.
 *
 * passist ships a standalone widget module meant for exactly this kind of
 * embedding (passist.org/api/animation-widget-demo.html); a raw iframe to
 * its app pages would drag in their nav chrome. Juggling Lab has no such
 * widget, and its /anim endpoint (an interactive page, not an image, since
 * the Kotlin Multiplatform rewrite) hangs indefinitely when framed cross-origin
 * -- loads fine standalone, so it's not an X-Frame-Options/CSP block, more
 * likely its WASM bundle relies on IndexedDB caching that's unavailable to a
 * partitioned third-party iframe. Link out instead of shipping a dead spinner.
 */
export function AnimatorSlot({ pattern, propCount }: AnimatorSlotProps) {
  const [backend, setBackend] = useState<Backend>('passist')
  const encoded = encodeURIComponent(pattern)
  const passistUrl = `https://www.passist.org/siteswap/${encoded}?jugglers=1`
  const jlUrl = `https://jugglinglab.org/anim?pattern=${encoded}`
  const jif = useMemo(() => vanillaSiteswapToJif(pattern, propCount), [pattern, propCount])

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <Title order={5}>Animate</Title>
        <Anchor href={feedbackUrl(pattern)} target="_blank" rel="noreferrer" size="xs" c="dimmed">
          Something look wrong? Let us know
        </Anchor>
      </Group>
      <Text size="xs" c="dimmed">
        Our own animator is on the way; these are embedded from other juggling projects in the
        meantime.
      </Text>

      <SegmentedControl
        size="xs"
        value={backend}
        onChange={(v) => setBackend(v as Backend)}
        data={BACKEND_OPTIONS}
        style={{ alignSelf: 'flex-start' }}
      />

      {backend === 'passist' ? (
        <Stack gap={4}>
          {jif ? (
            <PassistWidget
              key={pattern}
              moduleUrl="https://passist.org/api/animation-widget-standalone.mjs"
              jif={jif}
            />
          ) : (
            <Text size="sm" c="dimmed">
              This pattern isn't in plain vanilla notation, so we can't build a passist animation
              for it here. Open it in passist directly instead.
            </Text>
          )}
          <Anchor href={passistUrl} target="_blank" rel="noreferrer" size="xs" c="dimmed">
            Open in passist
          </Anchor>
        </Stack>
      ) : null}

      {backend === 'jugglinglab' ? (
        <Stack gap={4} align="flex-start" className={classes.linkCard}>
          <Text size="sm">
            Juggling Lab doesn't embed reliably in-page (it hangs when loaded in an iframe here,
            though it works fine on their own site).
          </Text>
          <Anchor href={jlUrl} target="_blank" rel="noreferrer" size="sm">
            Open in Juggling Lab
          </Anchor>
        </Stack>
      ) : null}
    </Stack>
  )
}
