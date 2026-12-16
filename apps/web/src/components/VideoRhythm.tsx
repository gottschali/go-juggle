import { useEffect, useRef, useState } from 'react'
import { Button, Group, Text } from '@mantine/core'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { MetronomeIcon, StopIcon } from '../icons'
import { resumeAudio } from '../lib/beatAudio'
import { rhythmSchedule, type RhythmMode } from '../lib/rhythmSchedule'
import { tick } from '../lib/siteswapGame/metronome'
import { useTranslation } from 'react-i18next'

/**
 * Plays the throws as ticks, each pitched by its value like the trainer's
 * metronome: once as juggled, once on an even beat. Heard one after the
 * other, the difference is the unevenness of the juggling.
 */
export function VideoRhythm({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState<RhythmMode>()
  const timers = useRef<number[]>([])
  const stop = () => {
    for (const id of timers.current) window.clearTimeout(id)
    timers.current = []
    setPlaying(undefined)
  }
  // Stops when the clip is replaced or the page is left.
  useEffect(() => stop, [analysis])
  const play = (mode: RhythmMode) => {
    stop()
    const ticks = rhythmSchedule(analysis.throws, analysis.beatSec, mode)
    if (ticks.length === 0) return
    resumeAudio()
    setPlaying(mode)
    timers.current = ticks.map(({ atMs, value }) => window.setTimeout(() => tick(value), atMs))
    timers.current.push(
      window.setTimeout(() => setPlaying(undefined), ticks[ticks.length - 1].atMs + 300),
    )
  }
  const evenPossible = rhythmSchedule(analysis.throws, analysis.beatSec, 'even').length > 0
  return (
    <div>
      <Group gap="sm">
        <Button
          variant="default"
          leftSection={playing === 'juggled' ? <StopIcon /> : <MetronomeIcon />}
          onClick={() => (playing === 'juggled' ? stop() : play('juggled'))}
        >
          {t('video.hearItAsJuggled', 'Hear it as juggled')}
        </Button>
        <Button
          variant="default"
          disabled={!evenPossible}
          leftSection={playing === 'even' ? <StopIcon /> : <MetronomeIcon />}
          onClick={() => (playing === 'even' ? stop() : play('even'))}
        >
          {t('video.hearItOnAnEvenBeat', 'Hear it on an even beat')}
        </Button>
      </Group>
      <Text size="xs" c="dimmed">
        {t(
          'video.aTickForEveryThrowHigherForAHigherThrow',
          'A tick for every throw, higher for a higher throw. The two differ by how uneven the rhythm was.',
        )}
      </Text>
    </div>
  )
}
