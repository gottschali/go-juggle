import { Slider } from '@mantine/core'
import { dwellPctToBeats } from '@gojuggle/animator-core'
import { useTranslation } from 'react-i18next'
import { ANIMATOR_RANGES } from '../lib/animatorDefaults'

// The animator's three timing sliders, shared by the Pattern Animator and an
// embedded animator's settings. Each draws a track wider than what can be
// picked where the ends are limits of the animator rather than of juggling,
// and marks a few values to steer by.

interface SliderProps {
  value: number
  onChange: (value: number) => void
  /** The thumb's accessible name, where no visible label names the slider. */
  thumbLabel?: string
}

/**
 * Dwell, the share of its time a hand holds a prop: drawn from 0 to 100%, picked
 * within what the animator supports (20 to 95%). Hovering or dragging shows it
 * in beats, as Juggling Lab gives it.
 */
export function DwellSlider({ value, onChange, thumbLabel }: SliderProps) {
  const { t } = useTranslation()
  return (
    <Slider
      size="xs"
      // room for the marks' labels under the track
      mb="md"
      // the track drawn from 0 to 100%, the thumb within what the animator supports
      domain={[0, 100]}
      {...ANIMATOR_RANGES.dwellPct}
      step={1}
      value={value}
      onChange={onChange}
      marks={[25, 50, 75].map((v) => ({ value: v, label: `${v}%` }))}
      label={(v) =>
        t('animator.dwellHeldBeats', { beats: Math.round(dwellPctToBeats(v) * 100) / 100 })
      }
      thumbLabel={thumbLabel}
    />
  )
}

/** Tempo, the juggling's pace in beats per second. */
export function TempoSlider({ value, onChange, thumbLabel }: SliderProps) {
  return (
    <Slider
      size="xs"
      // room for the marks' labels under the track
      mb="md"
      {...ANIMATOR_RANGES.tempo}
      step={0.1}
      value={value}
      onChange={onChange}
      marks={[3, 4, 5].map((v) => ({ value: v, label: String(v) }))}
      label={null}
      thumbLabel={thumbLabel}
    />
  )
}

const { min: SPEED_MIN, max: SPEED_MAX } = ANIMATOR_RANGES.speed

/**
 * Playback speed on a doubling scale: each step of the track halves or
 * doubles it, so the default half speed sits in the middle, between an
 * eighth and double speed.
 */
export function SpeedSlider({ value, onChange, thumbLabel }: SliderProps) {
  return (
    <Slider
      size="xs"
      // room for the marks' labels under the track
      mb="md"
      min={Math.log2(SPEED_MIN)}
      max={Math.log2(SPEED_MAX)}
      step={1 / 12}
      value={Math.log2(Math.min(SPEED_MAX, Math.max(SPEED_MIN, value)))}
      onChange={(v) => onChange(Math.round(2 ** v * 100) / 100)}
      marks={[
        { value: -2, label: '¼x' },
        { value: -1, label: '½x' },
        { value: 0, label: '1x' },
      ]}
      label={null}
      // read out as the speed, not its logarithm
      thumbValueText={`${value}x`}
      thumbLabel={thumbLabel}
    />
  )
}
