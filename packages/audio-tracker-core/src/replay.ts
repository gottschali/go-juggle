// Offline replay harness (test / tuning only). Decodes a recorded file and runs
// it through the *rhythm* detection path — AudioPreparer → SignalAdapter →
// JugglingTracker — reporting the counted catches per run. This is the P0
// validation loop: it mirrors the live audio front-end but is deterministic and
// re-runnable, so SignalAdapter + TrackerConfig can be swept against known
// recordings.
//
// Depends on the node-only `node-web-audio-api` backend, so it is imported
// directly by the test rather than re-exported from the package barrel.

import { OfflineAudioContext } from "node-web-audio-api";
import { readFileSync } from "node:fs";
import { AudioPreparer } from "./AudioPreparer";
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
 * Decode a file to per-batch energy values via the same AnalyserNode path the
 * live AudioPreparer uses. Mirrors the legacy analyze.ts decode loop.
 */
export async function energyValues(
  filePath: string,
  batchSize = 512,
): Promise<{ values: number[]; batchDuration: number }> {
  const buf = readFileSync(filePath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  // Decode with an OfflineAudioContext (matches the live app's 48 kHz) so no
  // real audio output device is opened — headless/CI environments have none.
  const sampleRate = 48000;
  const decodeCtx = new OfflineAudioContext(1, 1, sampleRate);
  const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer as ArrayBuffer);
  const batchDuration = batchSize / audioBuffer.sampleRate;

  const offline = new OfflineAudioContext(
    audioBuffer.numberOfChannels,
    audioBuffer.length,
    audioBuffer.sampleRate,
  );
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  // node-web-audio-api's node is structurally a Web Audio source node.
  const preparer = new AudioPreparer(source as unknown as AudioNode);

  const totalBatches = Math.ceil(audioBuffer.length / batchSize);
  const values: number[] = [];
  // Sample the analyser at each batch boundary by suspending the offline render.
  // Track every chain and swallow late resume() rejections (the last suspend can
  // fire after rendering has already completed) so no promise is left dangling.
  const pending: Promise<void>[] = [];
  for (let i = 0; i < totalBatches; i++) {
    pending.push(
      offline
        .suspend(i * batchDuration)
        .then(() => {
          values.push(preparer.process(batchSize));
          return offline.resume();
        })
        .catch(() => {}),
    );
  }
  source.start(0);
  await offline.startRendering();
  await Promise.allSettled(pending);
  source.stop();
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
