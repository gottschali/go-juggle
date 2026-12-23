# ADR 0006: Polyrhythmic notation

- Status: proposed
- Date: 2026-11-08
- Issues: #144

## Context

In a polyrhythmic pattern the hands throw at different rates: in 3:2 one
hand throws three times while the other throws twice. Sync notation can
already write these, on a grid fine enough for both rhythms, but the result
is unreadable: the 4 ball 3:2 fountain is `(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)`,
and a 4:3 pattern takes twelve pairs, most of them empty "phantom" beats.

@don_kuehleon's proposal ("Polyrhythmic Siteswaps - Extended Notation
System") writes one cycle of the rhythm per sync bracket, each hand's throws
in curly braces:

```
({4,4,4},{6,6})            4 ball 3:2 fountain, (8,c)(0,0)(8,0)(0,c)(8,0)(0,0)
({4,4,4,4},{5.3,5.3,5.3})  4 ball 4:3 fountain
({9x,6,2x},{ax,3x})        97531 in 3:2
```

The number of throws in each brace is the rhythm. The faster hand keeps the
usual beat: it throws every second beat, as in sync, so its numbers mean what
they mean in sync. The slower hand's numbers are on that same beat, so they
are fractions in general. The proposal leaves open how to write fractions
(it rounds them to `5.3`), whether to use commas, and how to tell 3:2 from
6:4.

The facts below follow from the proposal and decide most of those questions.
Take an A:B rhythm with gcd(A, B) = 1 and A the faster hand. A cycle is 2A
beats long; the fast hand throws at 0, 2, ..., 2(A-1), the slow hand at the
multiples of 2A/B. So:

- **Every throw is a multiple of 2/B.** A throw lasts from one throw time to
  another, and both are multiples of 2/B. In 3:2 every throw is a whole
  number; in 4:3 they come in steps of ⅔ (4, 4⅔, 5⅓, 6, ...).
- **A fast-hand throw that stays in the fast hand is an even whole number.**
  Fractions come only from throws landing in the other hand than the one
  they started from, or from slow to slow.
- **`x` means crossing, nothing else.** As in sync, the hand a throw lands in
  follows from `x` alone, whatever the parity of the number.
- **Props are the sum over the cycle length**, as for any siteswap:
  `({4,4,4},{6,6})` sums to 24 over 6 beats, 4 props.
- **A:B with a common factor is a repeat.** In 6:4 the hands coincide twice
  per cycle, so `({4,4,4,4,4,4},{6,6,6,6})` is two cycles of
  `({4,4,4},{6,6})`, physically the same pattern.

## Decisions

### Polyrhythms compile to the one pattern model

Following ADR 0004, the notation compiles to `pattern` and every analysis
runs on that: validity, props, states, prime and composition, orbits, the
ladder and the animation (`pkg/siteswap/polyrhythm.go`). The compiled
pattern is the finest grid both hands fit on: with a:b the rhythm reduced, a
written beat is `unit` grid beats, b for an odd b and b/2 for an even one,
so the fast hand throws every 2·unit grid beats and the slow hand every
2a·unit/b. The 3:2 fountain compiles to 4s and 6s on a grid of 6 beats; the
sync notation's grid (8s and 12s) is twice as fine as it needs to be.

A pattern's `sites` say which grid beats each hand throws on. A fixed step
per hand would not do: with an asterisk the faster hand changes sides each
cycle. `step` keeps its meaning, the length of a notation beat, which for a
polyrhythm is a cycle, so rotations, parts and repeats move by whole cycles:
a rotation to a point where the hands don't throw together cannot be written
in braces. ADR 0004's ground state (each hand catches on every beat it
throws on, the props fill the catches in time order) reads the sites, and
otherwise carries over; where two catches tie in time there is more than
one ground state, as with an odd number of props in sync.

The compiled heights are not notation, so they are not capped by
`MaxThrowHeight`: a 4 ball 7:6 fountain compiles to throws of 28. ADR 0007
separates the notation's limit from the engine's.

What the sync grid gets wrong is translated back for a polyrhythm, on the
`Siteswap` it dumps:

| field | for a polyrhythm |
|---|---|
| `Period` | in cycles |
| `Span`, `FullPeriod` | in written beats |
| `MaxHeight` | the highest value, rounded up; `Heights` is left out, as values can be fractions |
| `Normalized`, `Composition`, `SiteOrbits` | in brace notation, values written out |
| `Error` | names the cycle, hand and throw as written, not a grid beat |
| `Beats` | a token per grid beat, the written cycle on its first, so the two rhythms are in time |
| `States`, `Name`, `Inverse`, `Entry`, `Exit` | left out for now |

Two new fields: `Polyrhythm` says the rhythm (`{Fast: 3, Slow: 2}`), and
`SyncNotation` writes the pattern in sync notation, the grid doubled where a
hand throws on an odd beat; both absent for other patterns.

### Grammar

A polyrhythmic cycle is a sync bracket of two braced lists:

```
Poly     <- '(' _ PolyHand _ ',' _ PolyHand _ ')'
PolyHand <- '{' _ PolyThrow (_ ',' _ PolyThrow)* _ '}'
          / '{' _ Throw+ _ '}'
```

- **Commas are optional** when every throw is a single character:
  `({444},{66})` is `({4,4,4},{6,6})`. A fraction needs the commas.
- **Heights follow ADR 0007**: one character, `0`-`9` then `a`-`o`,
  where throws sit side by side (`({444},{66})`), any number of digits
  where commas separate them (`({10,4,4},{...})`).
- **Every cycle has the same rhythm.** `({4,4,4},{6,6})({4,4,4,4},{...})`
  is an error for now. Changing rhythm needs transition throws and a grid
  fitting both rhythms; when that comes, it is the same notation.
- **An asterisk swaps the hands every cycle**, as in sync:
  `({6,7,6x},{6,5})*` is a 3:2 pattern whose fast hand changes sides each
  cycle.
- **A lone throw of several characters ends in a comma**, `{12,}`, as in
  vanilla (ADR 0007).
- Values are written with digits, `({9x,6,2x},{10x,3x})`, since commas
  separate them; letters are read too.
- Multiplexes inside braces and `^` repetition are left out of the first
  version.

### Fractions are exact, written with a fraction slash

A throw is stored exactly (as the compiled integer, `unit` times its value)
and never rounded.

It is displayed as its whole part followed by a superscript numerator, the
fraction slash (U+2044) and a subscript denominator: `5¹⁄₃`, `10²⁄₃`,
`4²⁄₇` (commas separate the throws, so the whole part can take digits).
Always this form, not the precomposed vulgar fractions (`⅓`): those exist
only for some denominators, so a 7:5 pattern would mix two styles.

Input accepts:

- the displayed form, so a copied pattern reads back;
- the fraction itself, `16/3` or `60/11`, the exact form in ASCII;
- a decimal, `5.3` or `10.7`, as the proposal writes them.

A value must land where the hand it goes to throws: with the throw's beat
and whether it crosses known, that is a short list of values. A decimal is
the one of them it is the rounding of, to the digits written. It cannot be
two: a hand throws at least 2 beats apart, so the values landing in it are
too, and one decimal place is always enough, whatever the rhythm. (An
earlier draft worried about B of 20 and more; that was for all multiples of
2/B, not the values that land.) A value that lands nowhere is an error
naming the nearest that do: "5.4 is no throw to the second hand in 3:2,
where the nearest are 3 and 6."

### One canonical form: reduced rhythm, fast hand first

A rhythm is reduced by its greatest common divisor, 6:4 to two cycles of
3:2, and those cycles to one where they repeat, as any repeated pattern is.
The rhythm is always shown faster to slower: 3:2, never 2:3.

The canonical form puts the fast hand first: `({6,6},{4,4,4})` normalizes to
`({4,4,4},{6,6})`. Which side is fast is a property of how someone juggles
it, not of the pattern. It is recorded where that already happens: the
practice log's hand tags (`HandSide`, for one-sided patterns) and a mirror
in the animator. For a polyrhythm, whether the pattern is one-sided comes
from Go, not from the vanilla-only check in `handSide.ts`.

### Display

- Info shows "Polyrhythm 3:2", and the number of cycles when the pattern
  takes more than one.
- The equivalent sync notation shows on hover only, where it exists (a
  compiled height above `o` has no sync notation).
- A sync pattern that is a polyrhythm says so and offers the brace form. It
  is one when each hand's throws (anything but 0; a 2 counts) are evenly
  spaced, the two spacings differ, and the hands throw together somewhere.
  This includes 2:1 patterns like `(4,6)(4,0)`, which are labelled too.
- The adjusted notation (`°`, the proposal's heights for equal empty-hand
  times) is shown as an option, and is never parsed: undoing it is
  ambiguous, since a throw too low to adjust keeps its value (in 3:2 an
  adjusted `1x` into the slow hand could stand for `1x` or `2x`).

### Generation

Both ways, since each finds patterns the other is awkward for:

- **From a rhythm.** Given A:B, props and a maximum height, search the state
  graph of the A:B schedule: a state is which coming throw times have a prop
  landing. It is the compiled sync grid with only the rhythm's slots allowed
  to throw or catch.
- **From existing patterns, by re-timing** (below): take sync patterns with
  empty throws, drop them, and re-time the rest onto the rhythm.

Sync generation comes from vanilla (`pkg/siteswap/sync_generator.go`).
Moving one hand of an async pattern a beat earlier makes it sync: a throw
from the moved hand to the other gets one beat longer, a throw the other
way one beat shorter, and the rest stay. Every sync pattern of n pairs
moves back to a vanilla pattern of 2n beats, so moving every vanilla
pattern of 2n beats, from both its even and its odd start, finds every sync
pattern, dropping those where a 1 from the unmoved hand would become a 0x.
The canonical form removes the duplicates (rotations, mirrors). A multiplex
moves throw by throw, so the vanilla multiplex patterns give the sync
multiplex ones. Tests check the result against trying every throw in every
hand.

In the generator, sync is a filter like prime or excited, with include,
exclude and only. Unlike those it defaults to exclude when a filter spec
leaves it out, since it adds a search rather than narrowing one; the API
and the browser cap a search with sync patterns at 10 and 5 pairs, which
take vanilla patterns of 20 and 10 beats.

### Re-timing, and a transformations page

A pattern is a set of throw times per hand and, for each throw, the time it
lands at, where it is thrown next. Its validity depends only on which throw
lands where, not on the times. So a pattern can be moved onto another
schedule with the same number of throws per hand per period, keeping which
throw lands where, and stays valid as long as every throw still lands after
it is thrown. Its numbers are recomputed from the new times.

Sliding async to sync is a re-timing, and so is the proposal's way of
deriving polyrhythms: `(6x,2x)(4,6x)(4x,0)(6,4)` has 4 throws in one hand
and 3 in the other once its 0 is dropped, and re-times to 4:3 as
`({5¹⁄₃x,4,4x,6},{2x,5¹⁄₃x,5¹⁄₃})`, the proposal's example 4. (Its section
8 writes the first throw without the `x`, which cannot be right: a throw
from the fast hand back to itself is an even whole number.) That pair is a
golden test.

Re-timing takes one pattern and a target rhythm, and is one tool on a new
**Siteswap transformations** page, registered in `appRegistry.ts` beside the
other siteswap tools. Each tool takes a pattern and returns a pattern,
computed in Go: re-time to a polyrhythm, slide between async and sync, and
later others (making a vanilla pattern sprung, ...), each specified in its
own issue.

### The animator runs on the grid, in the pattern's beats

The animator reads a polyrhythm as it reads a sync pattern, from the ladder
(throws by beat and hand), on the compiled grid. What it needs besides is
the grid's `unit`, which the ladder gives: the tempo and the dwell are in
the pattern's beats, so a grid beat lasts 1/unit of one, and the
choreography is asked about the pattern's beat, beat/unit, so a hand moves
through its path once a throw rather than once a grid beat. With unit 1, as
in 3:2, nothing changes. Ladder throws carry their written value (`label`,
`5¹⁄₃`) for the diagram, whose heights are grid heights.

It gains a metronome button, off by default, that plays the pattern's
ticks in time with the animation (below), for every pattern, not only
polyrhythms.

### The metronome plays the two rhythms

The polyrhythm metronome is the trainer's and the game's (`lib/beatAudio.ts`,
`lib/siteswapGame/metronome.ts`), extended rather than duplicated. It plays
each hand in its own voice, a higher tick for the fast hand and a lower one
for the slow hand, with an accent where they throw together (`handTick`).
It ticks with the animation, from the animator's own clock: animator-three
calls `onBeat` for each grid beat its clock passes, and `PatternAnimator`
hands that beat's throws to `onThrows`, so tempo, playback speed and pausing
need nothing of their own and `Beats` stays as it is.

Two options worth having, since the proposal stresses that the rhythm is
learnt from the sound of the catches:

- ticking on throws or on catches, the catches a dwell after the throws;
- equal dwell times or equal empty-hand times (the adjusted heights), which
  moves where the slow hand's catch falls.

## Order of work

0. Sync generation (done), which the polyrhythm generation builds on, and
   the heights of ADR 0007.
1. The sites on `pattern`, the grammar, exact fractions and the decimal
   rules, the canonical form, the translated fields and errors (done).
2. The Info display (done: the rhythm, and the sync notation on hover);
   detection of polyrhythms written in sync notation (done:
   `PolyrhythmNotation`, Info's "As a polyrhythm").
3. The metronome's two voices and its button in the animator (done:
   `handTick`, `onBeat`/`onThrows`, a Metronome button in the info page's
   animator and in the Pattern Animator). Ticking on catches and equal
   empty-hand times are left for later.
4. Generation from a rhythm (done: `PolyGenerator`, the generator's
   Rhythm, `--rhythm`, the API's `rhythm`). Height filters apply to whole
   values; a fraction is always allowed. Every site of the rhythm throws:
   a 0 is a beat its hand leaves out, and the hands no longer throw in the
   rhythm asked for (#365). A pattern of fewer cycles repeated is left to
   its own number of cycles.
5. The transformations page: slide (and sync generation from it), re-time to
   a polyrhythm (done: `Retime`, `Slide`, the API's `/retime` and `/slide`,
   the CLI's `retime` and `slide`, the Siteswap Transformations page).

## Alternatives considered

- **A separate polyrhythm type.** Every analysis would be written again for
  it, which ADR 0004 removed for sync and multiplex.
- **Throws counted in sub-beats** (one comment on the proposal: the slow hand
  throws every A sub-beats, the fast every B). No fractions, but the 4:3
  fountain becomes `({6,6,6,6},{8,8,8})`: the fast hand's numbers no longer
  mean what they do in sync, and the sum over the beats no longer counts
  the props without a scale factor.
- **Rounded decimals as the stored form**, as the proposal writes them. Not
  exact, so validity and every theorem built on it would depend on rounding,
  and the precision needed grows with B.
- **Precomposed vulgar fractions** (`5⅓`). Prettier where they exist, but
  Unicode has them only for some denominators.
- **One cycle of a larger rhythm instead of several cycles** (6:4 as itself).
  Physically the same pattern as two cycles of 3:2, so it would give one
  pattern two canonical forms.
- **Keeping the side of the fast hand in the pattern.** Mirror images would
  be different patterns, though they are the same pattern juggled the other
  way round, which the log's hand tags and the animator already express.
