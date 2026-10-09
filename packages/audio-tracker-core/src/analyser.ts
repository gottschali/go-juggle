// The Web Audio AnalyserNode's byte frequency data, computed in plain JS from a
// block of samples (https://webaudio.github.io/web-audio-api/#AnalyserNode):
// Blackman window, FFT, magnitude / N, then dB scaled into 0-255. Smoothing is
// left out because AudioPreparer sets smoothingTimeConstant to 0.
//
// The offline replay harness uses this instead of sampling a real AnalyserNode
// mid-render, which in node-web-audio-api races its render thread (#154). It
// reproduces node-web-audio-api's analyser bit for bit (f32 rounding included)
// on the recordings in data/.

const MIN_DECIBELS = -100;
const MAX_DECIBELS = -30;

const windows = new Map<number, Float32Array>();

/** The spec's Blackman window (alpha 0.16) of the given size. */
function blackman(size: number): Float32Array {
  let w = windows.get(size);
  if (!w) {
    const alpha = 0.16;
    const a0 = (1 - alpha) / 2;
    const a1 = 0.5;
    const a2 = alpha / 2;
    w = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      w[i] = a0 - a1 * Math.cos((2 * Math.PI * i) / size) + a2 * Math.cos((4 * Math.PI * i) / size);
    }
    windows.set(size, w);
  }
  return w;
}

/** In-place iterative radix-2 FFT; `re.length` must be a power of two. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] = re[a] + xr;
        im[a] = im[a] + xi;
      }
    }
  }
}

/**
 * AnalyserNode.getByteFrequencyData for one block of `frame.length` (the
 * fftSize, a power of two) time-domain samples, oldest first.
 */
export function byteFrequencyData(frame: Float32Array): Uint8Array {
  const n = frame.length;
  const w = blackman(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.fround(frame[i] * w[i]);
  fft(re, im);
  const out = new Uint8Array(n / 2);
  const scale = 255 / (MAX_DECIBELS - MIN_DECIBELS);
  for (let k = 0; k < n / 2; k++) {
    const magnitude = Math.fround(Math.hypot(re[k], im[k]) / n);
    const value = scale * (20 * Math.log10(magnitude) - MIN_DECIBELS);
    // -Infinity for a silent bin; Uint8Array would wrap, so clamp first
    out[k] = Number.isFinite(value) ? Math.min(255, Math.max(0, Math.floor(value))) : 0;
  }
  return out;
}
