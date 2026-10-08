import {
  ActionIcon,
  Anchor,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Title,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import { useMemo, useState } from 'react'
import { PauseIcon, PlayIcon } from '../icons'
import { PatternAnimator } from '@gojuggle/animator-react'
import type { Layers, PropStyle } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors } from '../colors'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import { vanillaSiteswapToJif } from '../lib/jif'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { PassistWidget } from './PassistWidget'
import classes from './AnimatorSlot.module.css'

// Fixed for this early embed -- no settings UI here yet, just a
// general-purpose preset verified across animator-presets' curated-pattern
// matrix and the harness's own defaults.
const OURS_LAYERS: Layers = { props: true, hands: true, traces: true, body: true, floor: true }
const OURS_PRESET = 'cascade'
const OURS_DWELL_PCT = 60
const OURS_TEMPO = 4
const OURS_PROP: PropStyle = {
  type: 'ball',
  ringSpin: { axis: 'x', reverse: false },
  clubSpin: { axis: 'x', reverse: false },
  colors: animatorPropColors,
  overrides: {},
}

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

type Backend = 'passist' | 'jugglinglab' | 'ours'

const BACKEND_OPTIONS: { label: string; value: Backend }[] = [
  { label: 'passist', value: 'passist' },
  { label: 'Juggling Lab', value: 'jugglinglab' },
  { label: 'Ours', value: 'ours' },
]

/**
 * Embeds third-party animators next to our own <PatternAnimator>, the
 * third ("Ours") backend in this switcher during the transition -- all
 * stay visible for direct comparison feedback while it's still marked
 * experimental.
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
  const [oursPlaying, setOursPlaying] = useState(true)
  const [oursError, setOursError] = useState<string | null>(null)
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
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

      {backend === 'ours' ? (
        <ExperimentalRibbon label="Beta">
          <div style={{ position: 'relative', height: 340 }}>
            <PatternAnimator
              key={pattern}
              pattern={pattern}
              preset={OURS_PRESET}
              dwellPct={OURS_DWELL_PCT}
              tempo={OURS_TEMPO}
              playing={oursPlaying}
              layers={OURS_LAYERS}
              prop={OURS_PROP}
              palette={animatorPalette}
              follow
              overlay={false}
              background={bodyColor}
              dark={colorScheme === 'dark'}
              onError={setOursError}
            />
            {oursError ? (
              <Text
                size="sm"
                c="dimmed"
                style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 1 }}
              >
                This pattern isn't in plain vanilla notation, so we can't build an animation for it
                here yet.
              </Text>
            ) : (
              <Tooltip label={oursPlaying ? 'Pause' : 'Play'}>
                <ActionIcon
                  size="lg"
                  variant="default"
                  aria-label={oursPlaying ? 'Pause' : 'Play'}
                  style={{ position: 'absolute', bottom: 12, right: 12, zIndex: 1 }}
                  onClick={() => setOursPlaying((p) => !p)}
                >
                  {oursPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
                </ActionIcon>
              </Tooltip>
            )}
          </div>
        </ExperimentalRibbon>
      ) : null}
    </Stack>
  )
}
