import { Siteswap } from "universal-siteswap";

/**
 * Client-side siteswap parsing for the trainer reel. Wraps `universal-siteswap`
 * so the rest of the app depends on a small, stable shape rather than the
 * library's internals. Handles vanilla, multiplex, sync and passing patterns.
 */

export interface BeatToken {
  /** Display string for this beat, e.g. "5", "[43]", "(4,4)", "" for a rest. */
  text: string;
  /** Numeric throw heights thrown on this beat (drives the metronome). */
  heights: number[];
  /** True for the implicit empty beat that sync patterns insert. */
  isRest: boolean;
}

export interface JugglerTokens {
  tokens: BeatToken[];
}

export interface ParsedPattern {
  valid: boolean;
  error?: string;
  /** Shared global period across all jugglers. */
  period: number;
  /** One entry per juggler: length 1 for solo, N for passing. */
  jugglers: JugglerTokens[];
}

// `universal-siteswap@0.0.2` does not export its `Hand` enum, so we use its raw
// numeric values. A beat's `toString(hand)` yields a clean token when passed the
// hand that actually throws on that beat (the wrong hand prefixes "L"/"R").
const HAND_RIGHT = 0;
const HAND_LEFT = 1;

const invalid = (error: string): ParsedPattern => ({
  valid: false,
  error,
  period: 0,
  jugglers: [],
});

export function parsePattern(notation: string): ParsedPattern {
  const trimmed = notation.trim();
  if (!trimmed) {
    return invalid("Enter a siteswap pattern");
  }

  let ss: Siteswap;
  try {
    ss = Siteswap.Parse(trimmed);
  } catch (err) {
    return invalid(err instanceof Error ? err.message : "Invalid siteswap");
  }
  if (!ss.isValid) {
    return invalid(ss.errorMessage || "Invalid siteswap");
  }

  const jugglers: JugglerTokens[] = ss.jugglers.map((jb) => {
    let hand = HAND_RIGHT;
    const tokens = jb.beats.map((beat) => {
      const token: BeatToken = {
        text: beat.toString(hand),
        heights: [...beat.RH, ...beat.LH].map((t) => t.dispHeight),
        isRest: beat.isEmpty(),
      };
      // Async throws alternate hands; sync and rest beats keep the same hand.
      if (beat.isAsync() && !beat.isEmpty()) {
        hand = hand === HAND_RIGHT ? HAND_LEFT : HAND_RIGHT;
      }
      return token;
    });
    return { tokens };
  });

  return { valid: true, period: ss.period, jugglers };
}

/**
 * Maps a throw height to a metronome pitch (Hz): higher throws sound higher,
 * each height a distinct pitch. Height 0 (a rest) is silent.
 */
export function heightToFrequency(height: number): number {
  if (height <= 0) {
    return 0;
  }
  // Chromatic steps anchored so a "3" sounds at A3 (220 Hz).
  return 220 * Math.pow(2, (height - 3) / 12);
}
