// The browser side of the detector: opens the microphone and delivers its
// audio as 16 kHz mono chunks, the form RunDetector takes.

import { SAMPLE_RATE } from './features.ts'
import { Resampler } from './resample.ts'

type AudioContextConstructor = typeof AudioContext

export class MicrophoneCapture {
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  /** stop() has been called: a start() still waiting on the browser gives up. */
  private stopped = false

  /** Ask for the microphone and start calling `onPcm` with 16 kHz mono samples. */
  async start(onPcm: (pcm: Float32Array) => void): Promise<void> {
    // The browser's voice processing is tuned for speech on a call: noise
    // suppression treats a catch as noise to remove, and automatic gain
    // pumps the level up between catches. The detector wants the raw room.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    // stop() may have run while the permission prompt was open: release the
    // microphone it has just granted rather than start listening to it.
    if (this.stopped) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    this.stream = stream
    const Context: AudioContextConstructor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext
    const context = new Context()
    this.context = context
    try {
      await context.audioWorklet.addModule(new URL('./pcm-worklet.js?no-inline', import.meta.url))
    } catch (err) {
      this.stop()
      throw err
    }
    // stop() may have been called while the worklet was loading.
    if (this.stopped) return

    const resampler = new Resampler(context.sampleRate, SAMPLE_RATE)
    const node = new AudioWorkletNode(context, 'pcm-capture')
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (this.context === context) onPcm(resampler.push(e.data))
    }
    context.createMediaStreamSource(stream).connect(node)
    // WebKit only runs nodes that lead to the destination. The processor
    // writes nothing to its output, so this plays silence.
    node.connect(context.destination)
    // A context created before the first user gesture starts suspended.
    await context.resume()
  }

  stop(): void {
    this.stopped = true
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    void this.context?.close()
    this.context = null
  }
}
