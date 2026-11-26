import { afterEach, describe, expect, test, vi } from 'vitest'
import { MicrophoneCapture } from './MicrophoneCapture'

afterEach(() => vi.unstubAllGlobals())

describe('MicrophoneCapture', () => {
  test('a stop while the permission prompt is open releases the microphone it grants', async () => {
    const track = { stop: vi.fn() }
    let grant!: (stream: unknown) => void
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: () => new Promise((resolve) => (grant = resolve)) },
    })
    const AudioContext = vi.fn()
    vi.stubGlobal('window', { AudioContext })

    const capture = new MicrophoneCapture()
    const started = capture.start(() => {})
    capture.stop()
    grant({ getTracks: () => [track] })
    await started

    expect(track.stop).toHaveBeenCalled()
    expect(AudioContext).not.toHaveBeenCalled()
  })
})
