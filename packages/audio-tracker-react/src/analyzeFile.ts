// Offline analysis of an uploaded recording, in the browser. Mirrors the core
// replay harness (energyValues → SignalAdapter → JugglingTracker) but runs on
// the native OfflineAudioContext instead of the node-only backend, so the same
// rhythm path that scores the live mic also scores a dropped-in file. Reuses
// TrackerBridge so the output is the same Sequence[] the live path produces.

import { AudioPreparer, Sequence, TrackerBridge } from "@gojuggle/audio-tracker-core";
import type { TrackerConfig } from "@gojuggle/audio-tracker-core";

export interface AnalyzeFileOptions {
  /** AnalyserNode fftSize / samples per batch. Power of two. Default 512. */
  batchSize?: number;
  /** Sample rate used for decoding, Hz. Default 48000. */
  sampleRate?: number;
  /** Overrides for the tracker's parameters. */
  trackerConfig?: Partial<TrackerConfig>;
}

/** Decode an audio File and run the rhythm tracker over it; return the runs. */
export async function analyzeAudioFile(
  file: File,
  opts: AnalyzeFileOptions = {},
): Promise<Sequence[]> {
  const batchSize = opts.batchSize ?? 512;
  const sampleRate = opts.sampleRate ?? 48000;

  const arrayBuffer = await file.arrayBuffer();
  // Decode with an OfflineAudioContext so no real output device is opened.
  const decodeCtx = new OfflineAudioContext(1, 1, sampleRate);
  const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
  const batchDuration = batchSize / audioBuffer.sampleRate;

  const offline = new OfflineAudioContext(
    audioBuffer.numberOfChannels,
    audioBuffer.length,
    audioBuffer.sampleRate,
  );
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  const preparer = new AudioPreparer(source);

  // Sample the analyser at each batch boundary by suspending the render, exactly
  // as the core replay harness does. Swallow late resume() rejections: the final
  // suspend can fire after rendering has already finished.
  const totalBatches = Math.ceil(audioBuffer.length / batchSize);
  const values: number[] = [];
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

  const sequences: Sequence[] = [];
  const bridge = new TrackerBridge(
    () => {},
    (seq) => sequences.push(seq),
    batchDuration,
    opts.trackerConfig ?? {},
  );
  for (const v of values) bridge.update(v);
  bridge.stop();
  return sequences;
}
