# ADR 0012: Several notations, one pattern

- Status: proposed
- Date: 2026-12-17
- Issues: #393, #458

## Context

The app reads vanilla, sync, multiplex, passing (`<|>`) and polyrhythmic
(ADR 0006) siteswaps, and now Prechac notation (`4.5p 3 3`, PrechacThis's
`[p(4.5,1,7),p(3,0,3),p(3,0,3)]`). More may follow, such as the
multi-hand notation siteswap.js reads. A pattern string
travels everywhere: the `?pattern=` URL, the `siteswaps` table's unique
notation, a trick's siteswap, list items, trivia keys, the CLI, the API,
MCP and the wasm module. So the questions are how a pattern is stored, how
one notation is told from another, and what counts as the same pattern.

## Decisions

### One self-describing string per pattern

Every notation is an input syntax that compiles to the one pattern model
(ADR 0004). A pattern is stored, linked and keyed by one canonical string.
There is no separate "notation kind" field: it would have to travel beside
the string through every place above.

### The canonical string uses the simplest notation that writes it

In order: vanilla, then sync or multiplex, then passing `<|>`, then
polyrhythm, then Prechac only where nothing else can write the pattern.
So `4p 3` (two jugglers throwing together) is stored as `<4p3|34p>`, and
every way of writing one pattern reaches the same row: a new notation adds
a way in, not new rows. A passing pattern is the same written from any
juggler (`<34p|4p3>` is `<4p3|34p>`), as a sync pattern is the same
mirrored.

### Notations are told apart by markers, never by guessing

`(` is sync, `[` multiplex, `<` passing, `{` a polyrhythm. Prechac is a
pass (`p`) outside `<>`, a fractional height, an `N:` prefix, or
PrechacThis's `[p(...)]`. Text with no marker reads as before: `5 3 1`
stays an error rather than becoming a pattern for two jugglers. A new
notation gets a marker of its own.

### The juggler count

Prechac needs the number of jugglers, which the throws do not say. The
string carries it as a prefix, `3: 7/3p2 5/3p1`, left out for the usual
two, so the stored and the shown string are the same. Where an app enables
it, the pattern input shows the count as a juggler control beside the text
(a select of 1 to 10), which writes the prefix, so no one types it.

### A pattern is what is juggled

The 3-count, `4.5p 3 3`, is two jugglers taking turns at 966: not the solo
966. It has its own catalog row and trick. Siteswap Info shows both on one
page: a Prechac pattern whose jugglers take turns opens its vanilla
siteswap's page, whose passing section has the interface, the Prechac form
and the throws' names (zip, flip, heff, ...).

### Fractions: one reader, one writer

Every notation reads the same forms: `16/3`, `5¹⁄₃`, and a decimal, which
must round to the one value that lands where its catcher throws; it is not
cut short. The writer uses one decimal digit where that is exact, `4.5`,
which most jugglers know, and `5¹⁄₃` otherwise. For Prechac that second
form is a trial: if it is well received, every notation may move to it.
Polyrhythms keep writing `5¹⁄₃` meanwhile. Typing fractions belongs to
the siteswap keyboard (#458).

## Consequences

- One key everywhere; a change to a canonical form bumps
  `SiteswapAnalysisVersion`, and the server moves stored rows at startup.
- The grammar has to keep the markers distinct as notations are added.
- Jugglers a fraction of a beat apart (four jugglers, period 2) are
  written only in Prechac. Drawing them over time (ladder, states, beat
  reel) needs the pattern model's per-hand throw times, which only
  polyrhythms use so far (ADR 0006).

## References

- Multi-hand notation, as siteswap.js reads it
  (https://github.com/neunato/siteswap.js): a likely next notation.
- Daniel Simu, Notation Comparison Evaluations, 2022
  (https://danielsimu.nl/research/posts/notation_evaluation/): siteswap
  beside Body Trick Notation, Mills Mess State Transition Diagrams,
  Beatmap, Harmonic Throws, SOJUP, Rhythmic Catches and IMBO. Most of
  those describe what siteswap leaves out (body throws, paths, inside and
  outside, timing within a beat), so adopting one means extending the
  pattern model, not only adding a marker.
