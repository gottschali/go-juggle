import { Box, Button, Group, NavLink, SegmentedControl, Slider, Switch, Text } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { mount, type AnimatorThreeHandle, type MountOpts } from '@gojuggle/animator-three'
import { useEffect, useRef, useState } from 'react'
import { animatorPalette, animatorPropColors, promoBackgrounds } from '../colors'
import { PlayIcon, RecordIcon, StopIcon } from '../icons'
import { AVATAR_URL } from '../lib/animatorSettings'
import { beatAudioStream, resumeAudio } from '../lib/beatAudio'
import { buildRun, PLAYBOOK, type PromoRun } from '../lib/promoPlaybook'
import { playThrows } from '../lib/propSounds'
import { recordCanvas } from '../lib/recordCanvas'

// Plays the promotion video's scenes (lib/promoPlaybook.ts, where they are
// changed) in one go and records them. A dev tool, in English only.

/** The film's size in pixels: a reel's on Instagram, or a screen's. */
const SIZES = { portrait: [1080, 1920], landscape: [1920, 1080] } as const
type Shape = keyof typeof SIZES

const clockTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

export default function PromoVideo() {
  const stage = useRef<HTMLDivElement>(null)
  const { ref: room, width, height } = useElementSize()
  const scene = useRef<AnimatorThreeHandle>(null)
  const [light, setLight] = useState(true)
  const [shape, setShape] = useState<Shape>('portrait')
  const [sound, setSound] = useState(true)
  // slower than life, so there is time to see each trick
  const [speed, setSpeed] = useState(0.6)
  const [from, setFrom] = useState(0)
  const [run, setRun] = useState<PromoRun | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<'stopped' | 'playing' | 'recording'>('stopped')
  const [resting, setResting] = useState(false)
  const [now, setNow] = useState(0)
  const stopRecording = useRef<(() => void) | null>(null)

  const stop = () => {
    stopRecording.current?.()
    stopRecording.current = null
    setState('stopped')
  }
  // beats played of the loop the last scene ends in
  const looped = useRef(0)
  const onBeat = (beat: number) => {
    if (!run) return
    if (beat >= 0 && ++looped.current > run.end) return stop()
    setNow(
      Math.max(
        0,
        run.acts.findLastIndex((a) => a.beat <= beat),
      ),
    )
    if (sound) playThrows(run.soundsOn(beat))
  }
  const beat = useRef(onBeat)
  useEffect(() => {
    beat.current = onBeat
  })

  const opts = useRef<MountOpts>(null)
  useEffect(() => {
    opts.current = {
      tempo: run?.tempo ?? 4,
      speed,
      playing: state !== 'stopped',
      layers: { props: true, hands: true, traces: false, body: true },
      prop: { type: 'ball', colors: animatorPropColors, overrides: {} },
      acts: run?.acts,
      palette: animatorPalette,
      overlay: false,
      background: promoBackgrounds[light ? 'light' : 'dark'],
      dark: !light,
      debug: false,
      figureUrl: AVATAR_URL,
      onBeat: (b) => beat.current(b),
      onStartRest: setResting,
    }
    scene.current?.setOpts(opts.current)
  }, [run, state, light, speed])
  useEffect(() => {
    const handle = mount(stage.current!, opts.current!)
    scene.current = handle
    return () => {
      stopRecording.current?.()
      handle.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    let gone = false
    buildRun(PLAYBOOK.slice(from)).then(
      (r) => !gone && setRun(r),
      (e: unknown) => !gone && setError(String(e)),
    )
    return () => {
      gone = true
    }
  }, [from])
  useEffect(() => {
    if (!run) return
    scene.current?.setSim(run.sim)
    scene.current?.playStart()
  }, [run])

  const start = (as: 'playing' | 'recording') => {
    resumeAudio()
    looped.current = 0
    setNow(0)
    scene.current?.playStart()
    if (as === 'recording') {
      stopRecording.current = recordCanvas(scene.current?.getCanvas(), 'go-juggle-promo', {
        fps: 60,
        bitsPerSecond: 24_000_000,
        audio: sound ? beatAudioStream() : null,
      })
      if (!stopRecording.current) return setError('This browser cannot record the canvas.')
    }
    setState(as)
  }

  // The stage has the film's size in device pixels, whatever room there is to show it in.
  const [w, h] = SIZES[shape].map((n) => n / Math.min(window.devicePixelRatio, 2))
  const scale = Math.min(width / w, height / h) || 0
  const busy = state !== 'stopped'
  const seconds = run?.secondsAt(speed)
  return (
    <Group
      h="calc(100dvh - var(--app-shell-header-height, 0px) - 2 * var(--app-shell-padding, 0px))"
      wrap="nowrap"
      gap={0}
      align="stretch"
    >
      <Box ref={room} flex={1} miw={0} pos="relative" style={{ overflow: 'hidden' }}>
        <Box
          ref={stage}
          data-testid="promo-stage"
          pos="absolute"
          w={w}
          h={h}
          style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}
        />
        {busy && resting && (
          <Text
            pos="absolute"
            top="10%"
            w={w * scale}
            ta="center"
            fz={64}
            fw={700}
            c={promoBackgrounds[light ? 'dark' : 'light']}
          >
            Go!
          </Text>
        )}
      </Box>
      <Box w={300} p="sm" style={{ overflowY: 'auto' }}>
        <Group gap="xs" mb="sm">
          {busy ? (
            <Button leftSection={<StopIcon />} onClick={stop}>
              Stop
            </Button>
          ) : (
            <>
              <Button leftSection={<PlayIcon />} disabled={!run} onClick={() => start('playing')}>
                Play
              </Button>
              <Button
                leftSection={<RecordIcon />}
                variant="default"
                disabled={!run}
                onClick={() => start('recording')}
              >
                Record
              </Button>
            </>
          )}
        </Group>
        <SegmentedControl
          fullWidth
          mb="sm"
          disabled={busy}
          value={shape}
          onChange={(v) => setShape(v as Shape)}
          data={[
            { value: 'portrait', label: 'Reel (9:16)' },
            { value: 'landscape', label: '16:9' },
          ]}
        />
        <Switch
          mb="sm"
          label="Light background"
          checked={light}
          onChange={(e) => setLight(e.currentTarget.checked)}
        />
        <Switch
          mb="sm"
          label="Sound"
          checked={sound}
          disabled={busy}
          onChange={(e) => setSound(e.currentTarget.checked)}
        />
        <Text size="sm">Speed: {speed}x</Text>
        <Slider
          mb="sm"
          min={0.3}
          max={1}
          step={0.05}
          label={null}
          thumbLabel="Speed"
          disabled={busy}
          value={speed}
          onChange={setSpeed}
        />
        {error && <Text size="sm">{error}</Text>}
        <Text size="sm" c="dimmed">
          Starts from the scene you pick{seconds && `, ${clockTime(seconds.at(-1)!)} long`}
        </Text>
        {PLAYBOOK.map(({ label, pattern }, i) => (
          <NavLink
            key={i}
            data-scene={i}
            component="button"
            disabled={busy && i !== from + now}
            active={i === (busy ? from + now : from)}
            label={label}
            description={pattern}
            rightSection={
              seconds && i >= from ? <Text size="xs">{clockTime(seconds[i - from])}</Text> : null
            }
            onClick={() => !busy && setFrom(i)}
          />
        ))}
      </Box>
    </Group>
  )
}
