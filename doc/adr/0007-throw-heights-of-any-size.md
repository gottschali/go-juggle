# ADR 0007: Throw heights of any size

- Status: accepted
- Date: 2026-11-08
- Issues: #144

## Context

A throw height is one character: `0`-`9`, then `a`-`o` for 10 to 24.
`MaxThrowHeight = 24` (`throw.go`) stops there because the next letter, `p`,
is the pass modifier, and `x` marks a crossing, so the letters cannot simply
go on.

That constant does three jobs that have different limits:

1. **Notation.** What a height can be written as: one character.
2. **Storage.** `Height` is a `uint`, which needs no limit of its own.
3. **Algorithms.** Vanilla states are a `uint64` bitmask, one bit per beat
   ahead, so the state graph, the generator and the prime search are
   limited to heights below 64. `primegraph.go` and `search.go` check
   against `MaxThrowHeight`.

`parser.go` checks every compiled throw against the notation's limit, so
validity and the prop count, which work for any height, refuse a pattern
they could handle. Polyrhythms (ADR 0006) make this matter: a pattern
compiles to the sync grid, where a 4 ball 7:6 fountain throws 28s, and an
exact fraction like `16/3` needs a two-digit numerator.

## Decisions

### A height takes several digits where the notation separates throws

Where the notation already puts something between the throws, a height is
a whole number of any length. Where throws sit side by side, it stays one
character.

- **Sync slots** hold exactly one throw or one multiplex per hand, so
  `(10,2x)` is unambiguous.
- **Polyrhythm braces** with commas: `({10,4,4},{...})`.
- **Vanilla sequences and multiplexes** sit side by side, so commas there
  are opt-in: `11,2,2` and `[26,2]`. A list with a comma takes a full number
  from each item; a list without one is single characters, as now. A
  single throw ends in a comma, `25,`, or it would read as `2` and `5`.

A number has no leading zero, and goes up to 999 (`MaxNotationHeight`): a
pattern's states take memory in proportion to its highest throw, and the
API reads notation from anyone.

Letters keep their meaning everywhere: `(a,2x)` and `(10,2x)` are the same
pattern.

Every string that parses today keeps its meaning: commas in a vanilla
sequence and two digits in a sync slot are errors now.

### Output keeps letters up to 24

A pattern is written as now while every throw is at most 24, and with
commas (or several digits in a sync slot) only when a throw is higher. The
`Normalized` forms stored in the database therefore stay as they are.

### Each analysis states its own limit

`MaxThrowHeight` stays the limit of one-character heights and nothing else;
the parser no longer checks compiled throws against it. The general pattern
model (ADR 0004) has no limit: its states are slices. `VanillaSiteswap`'s
states are bits of a `uint64`, so a vanilla pattern with a throw above 63 is
read as a one-handed pattern instead, which validates, counts its props and
has its states, orbits and canonical form like any other, without the
analyses only vanilla has (entry and exit, inverse, scramblable). The state
graph, the generator and the prime search keep their limit of 24, which is
about how long they take, not what they can represent.

## Alternatives considered

- **Letters past `o`**, skipping `p` and `x`. Juggling Lab and other tools
  read `p` and `x` as modifiers, so the same string would mean two things
  in two tools, and it still stops at 35.
- **Spaces as the separator.** The grammar ignores whitespace today, so
  `10 10 1` reads as `10101`; giving spaces a meaning would change what
  existing input says.
- **An escape around a multi-digit throw**, like `{10}`. Curly braces are
  the polyrhythm brackets now (ADR 0006), and the other brackets all have a
  meaning already.
