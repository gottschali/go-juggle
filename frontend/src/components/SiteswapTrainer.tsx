import {
  ActionIcon,
  Group,
  Slider,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { PauseIcon } from "@phosphor-icons/react/dist/icons/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/icons/Play";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/icons/ArrowCounterClockwise";
import { ArrowsOutIcon } from "@phosphor-icons/react/dist/icons/ArrowsOut";
import { ArrowsInIcon } from "@phosphor-icons/react/dist/icons/ArrowsIn";
import { MetronomeIcon } from "@phosphor-icons/react/dist/icons/Metronome";
import { SealWarningIcon } from "@phosphor-icons/react/dist/icons/SealWarning";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playChord, resumeAudio } from "../lib/beatAudio";
import { heightToFrequency, parsePattern } from "../lib/siteswapBeats";
import { SiteswapReel } from "./SiteswapReel";
import classes from "./SiteswapTrainer.module.css";

interface SiteswapTrainerProps {
  pattern: string;
  onPatternChange: (pattern: string) => void;
}

const MIN_BEAT_S = 0.1;
const MAX_BEAT_S = 1.0;
const DEFAULT_BEAT_S = 0.25;
const CONTROLS_HIDE_MS = 2500;

/** Fire `onBeat` every `intervalMs` while `running`, with no stale closures. */
function useBeatClock(
  running: boolean,
  intervalMs: number,
  onBeat: () => void,
) {
  const saved = useRef(onBeat);
  useEffect(() => {
    saved.current = onBeat;
  }, [onBeat]);
  useEffect(() => {
    if (!running) {
      return;
    }
    const id = window.setInterval(() => saved.current(), intervalMs);
    return () => window.clearInterval(id);
  }, [running, intervalMs]);
}

const jugglerLabel = (index: number, total: number): string | undefined =>
  total > 1 ? `Juggler ${String.fromCharCode(65 + index)}` : undefined;

export function SiteswapTrainer({
  pattern,
  onPatternChange,
}: SiteswapTrainerProps) {
  const parsed = useMemo(() => parsePattern(pattern), [pattern]);
  const period = parsed.period;
  const running = parsed.valid && period > 0;
  // Always render at least one reel — empty when the pattern is invalid.
  const jugglers = parsed.jugglers.length > 0 ? parsed.jugglers : [{ tokens: [] }];

  const [beatIndex, setBeatIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [beatDuration, setBeatDuration] = useState(DEFAULT_BEAT_S);
  const [metronome, setMetronome] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [viewportH, setViewportH] = useState(() =>
    typeof window === "undefined" ? 800 : window.innerHeight,
  );

  const beatIndexRef = useRef(0);
  const seek = useCallback((index: number) => {
    beatIndexRef.current = index;
    setBeatIndex(index);
  }, []);

  // Derive an always-in-range index instead of storing (and re-syncing) one, so
  // a shortened pattern can't leave the position out of bounds.
  const safeIndex = period > 0 ? ((beatIndex % period) + period) % period : 0;

  const handleBeat = useCallback(() => {
    if (period <= 0) {
      return;
    }
    const next = ((beatIndexRef.current % period) + 1) % period;
    seek(next);
    if (metronome) {
      const freqs = parsed.jugglers
        .flatMap((juggler) => juggler.tokens[next]?.heights ?? [])
        .map(heightToFrequency);
      playChord(freqs);
    }
  }, [period, metronome, parsed, seek]);

  // The clock is gated on `running`, so an invalid pattern simply pauses ticking
  // without needing to flip `playing` back.
  useBeatClock(playing && running, beatDuration * 1000, handleBeat);

  const togglePlay = useCallback(() => {
    if (!running) {
      return;
    }
    resumeAudio(); // unlock audio within this user gesture
    setPlaying((p) => !p);
  }, [running]);

  const toggleMetronome = () => {
    resumeAudio();
    setMetronome((m) => !m);
  };

  const reset = () => seek(0);
  const bpm = Math.round(60 / beatDuration);

  // Track viewport height so a maximized reel fills the page without scrolling.
  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Keyboard shortcuts while in the fullscreen "zen" view.
  useEffect(() => {
    if (!maximized) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMaximized(false);
      } else if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        togglePlay();
      }
    };
    // Capture phase: a focused Mantine Tooltip swallows Escape on bubble.
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [maximized, togglePlay]);

  // Auto-hide the control bar while playing in fullscreen; mouse movement
  // re-reveals it (setState lives in the timeout callback, not the effect body).
  useEffect(() => {
    if (!(maximized && playing && controlsVisible)) {
      return;
    }
    const id = window.setTimeout(
      () => setControlsVisible(false),
      CONTROLS_HIDE_MS,
    );
    return () => window.clearTimeout(id);
  }, [maximized, playing, controlsVisible]);

  // Slide quickly, then hold steady for the rest of the beat so the motion reads
  // as discrete steps rather than a constant scroll.
  const slideMs = Math.round(Math.min(beatDuration * 1000 * 0.4, 220));

  const reel = maximized
    ? (() => {
        const rowsAbove = 4;
        const rowsBelow = 1;
        const visible = rowsAbove + rowsBelow + 1;
        // Controls auto-hide and the input/strip are gone, so use nearly the
        // whole viewport for big, read-from-across-the-room throws.
        const rowHeight = Math.min(
          260,
          Math.max(96, Math.floor((viewportH - 120) / visible)),
        );
        return { rowsAbove, rowsBelow, rowHeight, maxWidth: 720 };
      })()
    : { rowsAbove: 4, rowsBelow: 1, rowHeight: 88, maxWidth: 300 };

  const showControls = !maximized || !playing || controlsVisible;

  let inputRight: React.ReactNode = null;
  if (pattern.trim().length > 0) {
    inputRight = parsed.valid ? (
      <CheckCircleIcon
        size={20}
        color="var(--mantine-color-green-6)"
        aria-label="Valid siteswap"
      />
    ) : (
      <Tooltip label={parsed.error ?? "Invalid siteswap"} withArrow color="orange">
        <SealWarningIcon
          size={20}
          color="var(--mantine-color-orange-5)"
          aria-label="Invalid siteswap"
          style={{ cursor: "default" }}
        />
      </Tooltip>
    );
  }

  return (
    <div
      className={maximized ? classes.maximized : undefined}
      onMouseMove={maximized ? () => setControlsVisible(true) : undefined}
      onPointerDown={maximized ? () => setControlsVisible(true) : undefined}
    >
      <Stack gap="md" className={maximized ? classes.inner : undefined}>
        {!maximized && (
          <TextInput
            label="Siteswap pattern"
            placeholder="e.g. 97531, [43]23, (4,4)"
            value={pattern}
            onChange={(event) => onPatternChange(event.currentTarget.value)}
            rightSection={inputRight}
            rightSectionWidth={32}
            styles={{
              input: { fontFamily: "var(--mantine-font-family-monospace)" },
            }}
          />
        )}

        <Group justify="center" gap="lg" align="stretch">
          {jugglers.map((juggler, index) => (
            <div
              key={index}
              className={classes.reelWrap}
              style={{ maxWidth: reel.maxWidth }}
            >
              <SiteswapReel
                tokens={juggler.tokens}
                currentIndex={safeIndex}
                rowsAbove={reel.rowsAbove}
                rowsBelow={reel.rowsBelow}
                rowHeight={reel.rowHeight}
                slideMs={slideMs}
                label={jugglerLabel(index, jugglers.length)}
              />
            </div>
          ))}
        </Group>

        <Group
          justify="space-between"
          align="center"
          wrap="wrap"
          gap="md"
          className={`${classes.controls} ${
            maximized && !showControls ? classes.controlsHidden : ""
          }`}
        >
          <Group gap="xs">
            <Tooltip label={playing ? "Pause" : "Play"}>
              <ActionIcon
                size="lg"
                variant="filled"
                onClick={togglePlay}
                disabled={!running}
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Reset to start">
              <ActionIcon
                size="lg"
                variant="default"
                onClick={reset}
                disabled={!running}
                aria-label="Reset to start"
              >
                <ArrowCounterClockwiseIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={metronome ? "Mute metronome" : "Metronome"}>
              <ActionIcon
                size="lg"
                variant={metronome ? "filled" : "default"}
                onClick={toggleMetronome}
                aria-label="Metronome"
                aria-pressed={metronome}
              >
                <MetronomeIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={maximized ? "Exit fullscreen" : "Maximize"}>
              <ActionIcon
                size="lg"
                variant="default"
                onClick={() => setMaximized((m) => !m)}
                aria-label={maximized ? "Exit fullscreen" : "Maximize"}
              >
                {maximized ? (
                  <ArrowsInIcon size={18} />
                ) : (
                  <ArrowsOutIcon size={18} />
                )}
              </ActionIcon>
            </Tooltip>
          </Group>

          <Stack gap={2} className={classes.speed}>
            <Text size="xs" c="dimmed">
              {beatDuration.toFixed(2)} s/beat · {bpm} BPM
            </Text>
            <Slider
              min={MIN_BEAT_S}
              max={MAX_BEAT_S}
              step={0.01}
              value={beatDuration}
              onChange={setBeatDuration}
              label={(v) => `${v.toFixed(2)} s`}
              thumbLabel="Beat duration"
            />
          </Stack>
        </Group>

        {!maximized && running && (
          <Stack gap={4}>
            {parsed.jugglers.map((juggler, ji) => (
              <div key={ji} className={classes.strip}>
                {parsed.jugglers.length > 1 ? (
                  <Text size="xs" c="dimmed" className={classes.stripLabel}>
                    {jugglerLabel(ji, parsed.jugglers.length)}
                  </Text>
                ) : null}
                {juggler.tokens.map((token, i) => {
                  const isCurrent = i === safeIndex;
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`${classes.chip} ${
                        isCurrent ? classes.chipCurrent : ""
                      } ${token.isRest ? classes.chipRest : ""}`}
                      onClick={() => seek(i)}
                      aria-label={`Jump to beat ${i + 1}`}
                      aria-current={isCurrent ? "true" : undefined}
                    >
                      {token.isRest ? "·" : token.text}
                    </button>
                  );
                })}
              </div>
            ))}
          </Stack>
        )}
      </Stack>
    </div>
  );
}
