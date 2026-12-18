# ADR 0013: Adding a notation

- Status: proposed
- Date: 2026-12-18
- Issues: #480

## Context

ADR 0012 settles what a pattern is once read: one canonical string, one
row, whichever notation it was typed in. It does not say which notations
to take on, or what taking one on involves. Each so far (sync, multiplex,
passing, polyrhythm, Prechac) touched the same places one at a time: the
grammar, the pattern model, the canonical writer, the pattern input and
keypad, the glossary, the CLI, the API, MCP and the analysis version.

The next request (#480) is the notation passers use on passing.zone and
in Bonauer's Passing Pattern Notations (notations.bonauer.me): a
line per juggler, the jugglers named A, B, C, a column per beat they all
throw on, and a letter after a height for whom a pass goes to:

```
3B 3 3            3-count
3A 3 3

3B 3 3C 3 3B 3    walking feed, 9 clubs
3A 3 3  3 3A 3
3  3 3A 3 3  3
```

That is a passing siteswap written sideways: the 3-count is `<3p33|3p33>`.
The walking feed is not writable yet, as `p` always passes to the next
juggler.

## Decisions

### What we take on

A notation is implemented when jugglers write patterns in it and it
compiles to the pattern model (ADR 0004), so every analysis holds for it
unchanged. One that describes what the model leaves out (orbits drawn as
causal arrows, manipulator instructions, body throws; see ADR 0012's
references) is linked to, not implemented, until the model grows to
hold it. Tools built around a notation, like Bonauer's, are a reference
for it, not something to port.

### Input, display and stored forms are separate

A notation can be a way in (the pattern input reads it), a way out (a
page shows it) or both. Only the canonical string of ADR 0012 is stored
and linked. So a notation that takes several lines, or that would put
characters a URL has to escape into `?pattern=`, can still be read and
shown without becoming a key.

### Checklist

A new notation is done when it has:

1. A marker of its own (ADR 0012), checked against every other
   notation's: a test reads one pattern in each and gets one canonical
   string.
2. Grammar that compiles to `pattern`, failing with a message that names
   the throw at fault.
3. A writer, if it is a way out, and its place in ADR 0012's order if it
   can be the canonical form.
4. Tests that it agrees with the notations already read: every pattern
   both can write reaches the same canonical string.
5. A bump of `SiteswapAnalysisVersion` if a stored canonical string
   changes.
6. The pattern input, keypad and glossary entry in the web app.
7. The CLI, API and MCP: the sync test (`cmd/siteswap-cli/sync_test.go`)
   holds them to one another.
8. A few seeded patterns in it, so it shows up in the dev database.

### Passes name their catcher

Inside `<|>`, a pass may name the juggler it goes to by letter, `3pC`,
the first juggler being A. A plain `p` still goes to the next juggler, so
every pattern stored so far keeps its string, and the writer names the
catcher only where it is not the next juggler. Upper case keeps the
letter apart from the heights a to o. Ten jugglers at most, A to J, as
for Prechac.

Once a pass can go to any juggler, the jugglers can be named in any
order and still write the same pattern, so the canonical form tries the
namings and keeps those that name the fewest catchers. A pattern whose
passes all go to the next juggler, as every one stored so far, is named
round the circle only, as before, so its string stays. Every naming is
tried for up to six jugglers; beyond that, only those round the circle,
so a pattern of seven or more jugglers written with its jugglers in
another order can get a canonical form of its own.

### Juggler rows

The row notation is read as a passing pattern and stored as one:

- A line per juggler, A first. Throws are separated by spaces; a height
  followed by a juggler's letter is a pass to that juggler, a bare height
  a self.
- On one line, `|` separates the rows, as it separates the jugglers
  inside `<|>`: `3B 3 3 | 3A 3 3`. A text field drops line breaks, so
  the pattern input turns pasted lines into this form.
- Its markers are a juggler's letter after a height, more than one line,
  or a `|` outside `<>`. A row with no pass, like C's in the walking
  feed, is read with the others.
- Every juggler throws on every column, so the rows must be the same
  length, and a height counts the jugglers' common beats, as inside `<|>`.
  Fractional heights, where jugglers throw at different times, stay with
  Prechac.

It is also a way out: the analysis of every async passing pattern has its
rows (`rows`), which the siteswap table, on Siteswap Info and a trick's
page alike, shows aligned in columns beside the jugglers' letters.

### The pass table

Every passing pattern gets a table of what each juggler throws: a row per
juggler, a column per beat, `S` for a self and `P` with the catcher's
letter for a pass. It is read off the juggler rows, so for now it shows
for the async passing patterns that have them. This is not
the passing interface (`passing_interface.go`): that says what *lands* on
each of one juggler's beats, for a vanilla pattern juggled four handed,
and is used to find compatible patterns. The table says what each
juggler *throws*, for any passing pattern.

### Who becomes whom, later

Bonauer's table ends each row with the juggler whose place that one takes
after a period (`-> C` at the end of a row, every juggler the next one by
default). It is to jugglers what an asterisk is to a sync pattern's
hands: one stretch written out, then the roles swapped, as in a walking
feed. It is left out for now: reading `->`, and finding the shortest
stretch after which a pattern repeats with its jugglers renamed, is a
step of its own.

## Consequences

- Walking feeds and other patterns where jugglers pass to more than one
  partner can be read, stored and shown.
- A pattern typed in rows is shown and linked as `<|>`, with its rows
  beside it.
- A trick's notation field takes pasted rows, on one line.
- Siteswap.js's multi-hand notation, whose throws go to named hands rather
  than jugglers, is a separate notation, left for when it is asked for.

## References

- Bonauer, Passing Pattern Notations, https://notations.bonauer.me
- The Passing Zone, https://passing.zone
- siteswap.js, https://github.com/neunato/siteswap.js: passing with `pN`,
  and a multi-hand notation by hand.
