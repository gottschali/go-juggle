/**
 * Tiny, reusable Web Audio metronome engine. Deliberately siteswap-agnostic so
 * any part of the app (the trainer reel, a future audio counter, etc.) can play
 * short tones on a beat. All calls are no-ops when there is no Web Audio support
 * (e.g. SSR or the `node` test environment), so callers never need to guard.
 */

type WindowWithWebkit = typeof globalThis & {
  webkitAudioContext?: typeof AudioContext
}

let context: AudioContext | null = null
// What every tone goes through, and where a recording listens in on it.
let output: GainNode | null = null
let tap: MediaStreamAudioDestinationNode | null = null

/** Lazily create (and memoise) a singleton AudioContext, or null if unavailable. */
export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null
  }
  const Ctor = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext
  if (!Ctor) {
    return null
  }
  if (!context) {
    context = new Ctor()
  }
  return context
}

/**
 * Resume the audio context. Browsers only allow audio to start from a user
 * gesture, so call this from a click/tap handler (e.g. the Play button) before
 * relying on {@link playChord}.
 */
export function resumeAudio(): void {
  const audio = getAudioContext()
  if (audio && audio.state === 'suspended') {
    void audio.resume()
  }
}

function outputOf(audio: AudioContext): GainNode {
  if (!output) {
    output = audio.createGain()
    output.connect(audio.destination)
  }
  return output
}

/** Everything played from here on as a sound track, for a recording; null without Web Audio. */
export function beatAudioStream(): MediaStream | null {
  const audio = getAudioContext()
  if (!audio) return null
  if (!tap) {
    tap = audio.createMediaStreamDestination()
    outputOf(audio).connect(tap)
  }
  return tap.stream
}

export interface ToneOptions {
  /** Note length in milliseconds. */
  durationMs?: number
  /** Oscillator waveform. */
  type?: OscillatorType
  /** Peak gain (0–1). */
  gain?: number
  /** Swells up and stops short, a struck tone played backwards. */
  swell?: boolean
  /** The pitch it ends on, as a multiple of the one it starts on. */
  glide?: number
}

/** Play several frequencies (Hz) simultaneously as one short percussive blip. */
export function playChord(frequencies: number[], options: ToneOptions = {}): void {
  const audio = getAudioContext()
  if (!audio) {
    return
  }
  const tones = frequencies.filter((f) => f > 0)
  if (tones.length === 0) {
    return
  }
  if (audio.state === 'suspended') {
    void audio.resume()
  }

  const { durationMs = 110, type = 'triangle', gain = 0.18, swell = false, glide = 1 } = options
  const now = audio.currentTime
  const dur = durationMs / 1000

  const envelope = audio.createGain()
  // Short attack/decay so repeated beats stay crisp instead of droning.
  envelope.gain.setValueAtTime(0.0001, now)
  envelope.gain.exponentialRampToValueAtTime(gain, now + (swell ? dur - 0.01 : 0.005))
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  envelope.connect(outputOf(audio))

  for (const frequency of tones) {
    const osc = audio.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(frequency, now)
    if (glide !== 1) osc.frequency.exponentialRampToValueAtTime(frequency * glide, now + dur)
    osc.connect(envelope)
    osc.start(now)
    osc.stop(now + dur)
  }
}

/** Play a single frequency (Hz). Convenience wrapper around {@link playChord}. */
export function playTone(frequency: number, options: ToneOptions = {}): void {
  playChord([frequency], options)
}
