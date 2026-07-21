// React binding for the juggling audio counter. This is the port of the Svelte
// glue (Controller + Recorder.svelte): it owns the mic lifecycle, drives the
// per-frame loop with requestAnimationFrame, and surfaces the tracker's output
// as React state. All juggling logic lives in @gojuggle/audio-tracker-core;
// this file only wires it to React and the browser.

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioPreparer, AudioProcessor, TrackerBridge } from "@gojuggle/audio-tracker-core";
import type { Sequence, TrackerConfig } from "@gojuggle/audio-tracker-core";
import { analyzeAudioFile } from "./analyzeFile";

export interface UseAudioCounterOptions {
  /** AnalyserNode fftSize / samples per batch. Power of two. Default 512. */
  batchSize?: number;
  /** Requested AudioContext sample rate, Hz. Default 48000. */
  sampleRate?: number;
  /** Overrides for the tracker's parameters. */
  trackerConfig?: Partial<TrackerConfig>;
}

export interface AudioCounterState {
  /** Live catch count of the in-progress run (0 when idle). */
  count: number;
  isRecording: boolean;
  /** True while an uploaded file is being decoded and analyzed. */
  isAnalyzing: boolean;
  /** Completed runs, in order. */
  sequences: Sequence[];
  /** Non-null after a failed start (e.g. mic permission denied) or analysis. */
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
  toggle: () => void;
  /** Decode an uploaded recording and append its runs to the log. */
  analyzeFile: (file: File) => Promise<void>;
  /** Clear the completed-run log and the live count. */
  reset: () => void;
}

export function useAudioCounter(opts: UseAudioCounterOptions = {}): AudioCounterState {
  const { batchSize = 512, sampleRate = 48000, trackerConfig } = opts;

  const [count, setCount] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [error, setError] = useState<string | null>(null);

  const processorRef = useRef<AudioProcessor | null>(null);
  const preparerRef = useRef<AudioPreparer | null>(null);
  const bridgeRef = useRef<TrackerBridge | null>(null);
  const rafRef = useRef(-1);
  const recordingRef = useRef(false);

  const stop = useCallback(() => {
    recordingRef.current = false;
    if (rafRef.current !== -1) cancelAnimationFrame(rafRef.current);
    rafRef.current = -1;
    bridgeRef.current?.stop();
    processorRef.current?.stopRecording();
    setIsRecording(false);
  }, []);

  const start = useCallback(async () => {
    if (recordingRef.current) return;
    setError(null);
    try {
      const processor = new AudioProcessor();
      const source = await processor.startRecording(sampleRate);
      const preparer = new AudioPreparer(source);
      const bridge = new TrackerBridge(
        setCount,
        (seq) => setSequences((prev) => [...prev, seq]),
        batchSize / sampleRate,
        trackerConfig ?? {},
      );
      processorRef.current = processor;
      preparerRef.current = preparer;
      bridgeRef.current = bridge;
      recordingRef.current = true;
      setIsRecording(true);
      setCount(0);

      const loop = () => {
        if (!recordingRef.current) return;
        bridge.update(preparer.process(batchSize));
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      stop();
    }
  }, [batchSize, sampleRate, trackerConfig, stop]);

  const toggle = useCallback(() => {
    if (recordingRef.current) stop();
    else void start();
  }, [start, stop]);

  const analyzeFile = useCallback(
    async (file: File) => {
      if (recordingRef.current) stop();
      setError(null);
      setIsAnalyzing(true);
      try {
        const runs = await analyzeAudioFile(file, { batchSize, sampleRate, trackerConfig });
        setSequences((prev) => [...prev, ...runs]);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsAnalyzing(false);
      }
    },
    [batchSize, sampleRate, trackerConfig, stop],
  );

  const reset = useCallback(() => {
    setSequences([]);
    setCount(0);
  }, []);

  // Stop the mic and the loop when the component unmounts.
  useEffect(() => () => stop(), [stop]);

  return { count, isRecording, isAnalyzing, sequences, error, start, stop, toggle, analyzeFile, reset };
}
