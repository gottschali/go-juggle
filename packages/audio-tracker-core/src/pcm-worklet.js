// AudioWorklet processor that hands the microphone's samples to the main
// thread, a few thousand at a time. It runs on the audio thread, in its own
// global scope, so it is plain JavaScript loaded by URL (MicrophoneCapture.ts)
// rather than a module the bundler compiles.

/* global AudioWorkletProcessor, registerProcessor */

const CHUNK = 2048

class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunk = new Float32Array(CHUNK)
    this.filled = 0
  }

  process(inputs) {
    const channels = inputs[0]
    if (!channels || channels.length === 0) return true
    const length = channels[0].length
    for (let i = 0; i < length; i++) {
      // Down-mix to mono.
      let sample = 0
      for (const channel of channels) sample += channel[i]
      this.chunk[this.filled++] = sample / channels.length
      if (this.filled === CHUNK) {
        this.port.postMessage(this.chunk.slice())
        this.filled = 0
      }
    }
    return true
  }
}

registerProcessor('pcm-capture', PcmCapture)
