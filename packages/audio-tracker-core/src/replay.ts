// Offline replay harness (test / tuning only). Decodes a recorded file and runs
// it through the *rhythm* detection path - AudioPreparer's energy →
// SignalAdapter → JugglingTracker - reporting the counted catches per run. This
// is the P0 validation loop: it mirrors the live audio front-end but is
// deterministic and re-runnable, so SignalAdapter + TrackerConfig can be swept
// against known recordings.
//
// Depends on the node-only `node-web-audio-api` backend, so it is imported
// directly by the test rather than re-exported from the package barrel.

import { OfflineAudioContext } from "node-web-audio-api";
import { readFileSync } from "node:fs";
import { byteFrequencyData } from "./analyser";
import { batchEnergy } from "./AudioPreparer";
import { SignalAdapter, type SignalAdapterConfig } from "./SignalAdapter";
import { JugglingTracker } from "./tracker";
import type { TrackerConfig } from "./types";

export interface ReplayResult {
  /** Counted catches for each completed run, in order. */
  runs: number[];
  /** Sum across all runs. */
  total: number;
}

export interface ReplayOptions {
  batchSize?: number;
  signalConfig?: Partial<SignalAdapterConfig>;
  trackerConfig?: Partial<TrackerConfig>;
}

/**
 * Decode a file to per-batch energy values, as the live AudioPreparer would
 * read them from its AnalyserNode at each batch boundary.
 *
 * Batch i is the analyser's view of the `batchSize` samples before
 * i * batchSize (silence for i = 0). The analyser math runs in JS
 * (`analyser.ts`) rather than on a node-web-audio-api AnalyserNode sampled by
 * suspending an offline render: that backend registers suspend() calls on a
 * separate thread, so some batches were dropped or read at the wrong moment
 * and the counts changed from run to run (#154). The JS analyser gives the
 * same values the backend's does when that works.
 */
export async function energyValues(
  filePath: string,
  batchSize = 512,
): Promise<{ values: number[]; batchDuration: number }> {
  const buf = readFileSync(filePath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  // Decode with an OfflineAudioContext (matches the live app's 48 kHz) so no
  // real audio output device is opened - headless/CI environments have none.
  const sampleRate = 48000;
  const decodeCtx = new OfflineAudioContext(1, 1, sampleRate);
  const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer as ArrayBuffer);
  const batchDuration = batchSize / audioBuffer.sampleRate;

  // The analyser down-mixes its input to mono by averaging the channels.
  const mono = new Float32Array(audioBuffer.length);
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    const channel = audioBuffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i];
  }
  for (let i = 0; i < mono.length; i++) mono[i] /= audioBuffer.numberOfChannels;

  const totalBatches = Math.ceil(audioBuffer.length / batchSize);
  const values: number[] = [];
  for (let i = 0; i < totalBatches; i++) {
    const frame = new Float32Array(batchSize);
    const end = i * batchSize;
    const start = Math.max(0, end - batchSize);
    frame.set(mono.subarray(start, end), batchSize - (end - start));
    values.push(batchEnergy(byteFrequencyData(frame)));
  }
  return { values, batchDuration };
}

/** Decode + run the rhythm tracker; return per-run catch counts. */
export async function replayFile(
  filePath: string,
  opts: ReplayOptions = {},
): Promise<ReplayResult> {
  const batchSize = opts.batchSize ?? 512;
  const { values, batchDuration } = await energyValues(filePath, batchSize);

  const adapter = new SignalAdapter(opts.signalConfig ?? {});
  const tracker = new JugglingTracker(opts.trackerConfig ?? {});
  const runs: number[] = [];
  let t = 0;
  for (const v of values) {
    const pCatch = adapter.update(v);
    t += batchDuration;
    for (const e of tracker.update({ t, pCatch })) {
      if (e.type === "runEnded") runs.push(e.count);
    }
  }
  for (const e of tracker.flush(t)) {
    if (e.type === "runEnded") runs.push(e.count);
  }
  return { runs, total: runs.reduce((a, b) => a + b, 0) };
}
