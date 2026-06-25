import {
  ActionIcon,
  Group,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { PauseIcon } from "@phosphor-icons/react/dist/icons/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/icons/Play";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/icons/ArrowCounterClockwise";
import { SealWarningIcon } from "@phosphor-icons/react/dist/icons/SealWarning";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

  const [beatIndex, setBeatIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [beatDuration, setBeatDuration] = useState(DEFAULT_BEAT_S);
  const [metronome, setMetronome] = useState(false);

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

  const togglePlay = () => {
    if (!running) {
      return;
    }
    resumeAudio(); // unlock audio within this user gesture
    setPlaying((p) => !p);
  };

  const reset = () => seek(0);

  const bpm = Math.round(60 / beatDuration);

  // Auto-scroll the current chip into view in each juggler's strip.
  const currentChipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    currentChipRefs.current.forEach((el) =>
      el?.scrollIntoView({ inline: "center", block: "nearest" }),
    );
  }, [safeIndex, parsed]);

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
    <Stack gap="md">
      <TextInput
        label="Siteswap pattern"
        placeholder="e.g. 97531, [43]23, (4,4)"
        value={pattern}
        onChange={(event) => onPatternChange(event.currentTarget.value)}
        rightSection={inputRight}
        rightSectionWidth={32}
        styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
      />

      {running ? (
        <>
          <Group justify="center" gap="lg" align="stretch">
            {parsed.jugglers.map((juggler, index) => (
              <div key={index} className={classes.reelWrap}>
                <SiteswapReel
                  tokens={juggler.tokens}
                  currentIndex={safeIndex}
                  slideMs={beatDuration * 1000}
                  label={jugglerLabel(index, parsed.jugglers.length)}
                />
              </div>
            ))}
          </Group>

          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="xs">
              <ActionIcon
                size="lg"
                variant="filled"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </ActionIcon>
              <ActionIcon
                size="lg"
                variant="default"
                onClick={reset}
                aria-label="Reset to start"
              >
                <ArrowCounterClockwiseIcon size={18} />
              </ActionIcon>
              <Switch
                checked={metronome}
                onChange={(event) => setMetronome(event.currentTarget.checked)}
                label="Metronome"
              />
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
                      ref={
                        isCurrent
                          ? (el) => {
                              currentChipRefs.current[ji] = el;
                            }
                          : undefined
                      }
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
        </>
      ) : (
        <Text c="dimmed" ta="center" py="xl">
          Enter a valid siteswap pattern to start practising.
        </Text>
      )}
    </Stack>
  );
}
