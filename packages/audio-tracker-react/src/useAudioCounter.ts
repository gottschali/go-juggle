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
  /** Called once per completed run (live or from an uploaded file), after
   *  it is tagged with the current pattern. */
  onSequence?: (sequence: Sequence) => void;
}

export interface AudioCounterState {
  /** Live catch count of the in-progress run (0 when idle). */
  count: number;
  isRecording: boolean;
  /** True while an uploaded file is being decoded and analyzed. */
  isAnalyzing: boolean;
  /** True once a raw catch has been heard but periodicity hasn't confirmed a
   *  run yet: the mic is picking something up, counting just hasn't started. */
  isDetecting: boolean;
  /** Completed runs, in order. */
  sequences: Sequence[];
  /** Non-null after a failed start (e.g. mic permission denied) or analysis. */
  error: string | null;
  /** Pattern being practised, tagged onto runs as they complete. */
  pattern: string;
  setPattern: (pattern: string) => void;
  start: () => Promise<void>;
  stop: () => void;
  toggle: () => void;
  /** Decode an uploaded recording and append its runs to the log. */
  analyzeFile: (file: File) => Promise<void>;
  /** Clear the completed-run log and the live count. */
  reset: () => void;
  /** Remove one completed run from the log. */
  removeSequence: (index: number) => void;
}

export function useAudioCounter(opts: UseAudioCounterOptions = {}): AudioCounterState {
  const { batchSize = 512, sampleRate = 48000, trackerConfig, onSequence } = opts;

  const [count, setCount] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pattern, setPatternState] = useState("");

  const processorRef = useRef<AudioProcessor | null>(null);
  const preparerRef = useRef<AudioPreparer | null>(null);
  const bridgeRef = useRef<TrackerBridge | null>(null);
  const rafRef = useRef(-1);
  const recordingRef = useRef(false);
  const patternRef = useRef("");
  // The latest callback, so a run completing mid-recording reaches the
  // caller's current state rather than the one from when recording began.
  const onSequenceRef = useRef(onSequence);
  useEffect(() => {
    onSequenceRef.current = onSequence;
  });

  const setPattern = useCallback((p: string) => {
    patternRef.current = p;
    setPatternState(p);
  }, []);

  const stop = useCallback(() => {
    recordingRef.current = false;
    if (rafRef.current !== -1) cancelAnimationFrame(rafRef.current);
    rafRef.current = -1;
    bridgeRef.current?.stop();
    processorRef.current?.stopRecording();
    setIsRecording(false);
    setIsDetecting(false);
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
        (seq) => {
          seq.pattern = patternRef.current;
          setSequences((prev) => [...prev, seq]);
          onSequenceRef.current?.(seq);
        },
        batchSize / sampleRate,
        trackerConfig ?? {},
        undefined,
        setIsDetecting,
      );
      processorRef.current = processor;
      preparerRef.current = preparer;
      bridgeRef.current = bridge;
      recordingRef.current = true;
      setIsRecording(true);
      setCount(0);
      setIsDetecting(false);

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
        for (const run of runs) run.pattern = patternRef.current;
        setSequences((prev) => [...prev, ...runs]);
        for (const run of runs) onSequenceRef.current?.(run);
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

  const removeSequence = useCallback((index: number) => {
    setSequences((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // Stop the mic and the loop when the component unmounts.
  useEffect(() => () => stop(), [stop]);

  return {
    count,
    isRecording,
    isAnalyzing,
    isDetecting,
    sequences,
    error,
    pattern,
    setPattern,
    start,
    stop,
    toggle,
    analyzeFile,
    reset,
    removeSequence,
  };
}
