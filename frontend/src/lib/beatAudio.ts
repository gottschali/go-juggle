/**
 * Tiny, reusable Web Audio metronome engine. Deliberately siteswap-agnostic so
 * any part of the app (the trainer reel, a future audio counter, etc.) can play
 * short tones on a beat. All calls are no-ops when there is no Web Audio support
 * (e.g. SSR or the `node` test environment), so callers never need to guard.
 */

type WindowWithWebkit = typeof globalThis & {
  webkitAudioContext?: typeof AudioContext;
};

let context: AudioContext | null = null;

/** Lazily create (and memoise) a singleton AudioContext, or null if unavailable. */
export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const Ctor =
    window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  if (!context) {
    context = new Ctor();
  }
  return context;
}

/**
 * Resume the audio context. Browsers only allow audio to start from a user
 * gesture, so call this from a click/tap handler (e.g. the Play button) before
 * relying on {@link playChord}.
 */
export function resumeAudio(): void {
  const audio = getAudioContext();
  if (audio && audio.state === "suspended") {
    void audio.resume();
  }
}

export interface ToneOptions {
  /** Note length in milliseconds. */
  durationMs?: number;
  /** Oscillator waveform. */
  type?: OscillatorType;
  /** Peak gain (0–1). */
  gain?: number;
}

/** Play several frequencies (Hz) simultaneously as one short percussive blip. */
export function playChord(
  frequencies: number[],
  options: ToneOptions = {},
): void {
  const audio = getAudioContext();
  if (!audio) {
    return;
  }
  const tones = frequencies.filter((f) => f > 0);
  if (tones.length === 0) {
    return;
  }
  if (audio.state === "suspended") {
    void audio.resume();
  }

  const { durationMs = 110, type = "triangle", gain = 0.18 } = options;
  const now = audio.currentTime;
  const dur = durationMs / 1000;

  const envelope = audio.createGain();
  // Short attack/decay so repeated beats stay crisp instead of droning.
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(gain, now + 0.005);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  envelope.connect(audio.destination);

  for (const frequency of tones) {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    osc.connect(envelope);
    osc.start(now);
    osc.stop(now + dur);
  }
}

/** Play a single frequency (Hz). Convenience wrapper around {@link playChord}. */
export function playTone(frequency: number, options: ToneOptions = {}): void {
  playChord([frequency], options);
}
