import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import type { AudioCounterState, AudioRun } from '@gojuggle/audio-tracker-react'
import { AudioCounterView } from './AudioCounterView'
import { signedIn } from '../../.storybook/msw-handlers'

const idle: AudioCounterState = {
  isRecording: false,
  isAnalyzing: false,
  isJuggling: false,
  elapsedSec: 0,
  catchesPerSecond: null,
  isNoisy: false,
  runs: [],
  micError: null,
  fileError: null,
  pattern: '',
  setPattern: fn(),
  start: fn(),
  stop: fn(),
  toggle: fn(),
  analyzeFile: fn(),
  removeRun: fn(),
  mergeRuns: fn(),
}

/** A run of one recording, starting `start` seconds into it. */
const run = (
  durationSec: number,
  catchesPerSecond: number | null,
  pattern = '531',
  start = 0,
): AudioRun => ({
  source: 1,
  start,
  end: start + durationSec,
  durationSec,
  catchesPerSecond,
  pattern,
  endedAt: new Date('2026-11-13T17:30:00'),
})

const meta = {
  component: AudioCounterView,
  tags: ['ai-generated'],
  args: {
    counter: idle,
    loggedIn: false,
    // Signed out, nothing is logged: the practice mode is not shown.
    practice: {
      trick: null,
      setTrick: fn(),
      minSeconds: 3,
      setMinSeconds: fn(),
      runs: new Map(),
      log: fn(),
      unlog: fn(),
      replace: fn(),
      onRun: fn(),
      openSession: undefined,
      loggedSeconds: 0,
    },
  },
} satisfies Meta<typeof AudioCounterView>

export default meta
type Story = StoryObj<typeof meta>

/** Before recording: the timer rests at zero and says what to do. */
export const Idle: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Start recording' }))
    await expect(args.counter.toggle).toHaveBeenCalled()
  },
}

/** The microphone is on and nobody is juggling yet. */
export const Listening: Story = {
  args: { counter: { ...idle, isRecording: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Listening for juggling')
  },
}

/** A run in progress: its time so far and, once a rhythm is heard, the catches that makes. */
export const Juggling: Story = {
  args: {
    counter: {
      ...idle,
      isRecording: true,
      isJuggling: true,
      elapsedSec: 42,
      catchesPerSecond: 2.9,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('0:42')).toBeVisible()
    await expect(canvas.getByText('about 122 catches')).toBeVisible()
  },
}

/**
 * Runs listed as they finish. The second one's rhythm could not be heard and
 * its pattern is a siteswap, so its catches come from the pattern's own rate;
 * the third has neither and shows no count.
 */
export const CompletedRuns: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  args: {
    counter: {
      ...idle,
      isRecording: true,
      runs: [run(34.4, 2.91, '3'), run(75, null, '3'), run(8.2, null, "Mills' Mess")],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('about 100')).toBeVisible()
    await expect(await canvas.findByText(/about 2\d\d/)).toBeVisible()
  },
}

/**
 * A run the detector cut in two at a quiet stretch: the second row's merge
 * button makes them one run again, the pause between them included.
 */
export const SplitRun: Story = {
  args: {
    counter: { ...idle, runs: [run(41, 2.9, '3', 5), run(22, 2.8, '3', 47.5)] },
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Merge with the run above' }))
    await expect(args.counter.mergeRuns).toHaveBeenCalledWith(
      args.counter.runs[0],
      args.counter.runs[1],
    )
  },
}

/** Recording somewhere too loud to hear catches in: the counter says so and points at the stopwatch. */
export const NoisyRoom: Story = {
  args: { counter: { ...idle, isRecording: true, isNoisy: true } },
}

/** The browser refused the microphone, or there is none. */
export const MicrophoneUnavailable: Story = {
  args: { counter: { ...idle, micError: 'Permission denied' } },
}

/** An upload that could not be decoded or was too large. */
export const UploadFailed: Story = {
  args: { counter: { ...idle, fileError: 'Unable to decode audio data' } },
}
