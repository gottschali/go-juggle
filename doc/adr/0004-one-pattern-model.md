# ADR 0004: One pattern model for every notation

- Status: accepted
- Date: 2026-10-29
- Issues: #51 (minimize patterns), #291 (composition of sync and multiplex), #290 (composition links)

## Context

`pkg/siteswap` has two representations. `VanillaSiteswap` holds a list of
heights; `MultiHandedSiteswap` holds everything else, with sync, multiplex and
passing as flags and throws stored per notation beat, per hand. The parser
picks one, and most analyses exist only for vanilla, or twice:

| analysis | vanilla | sync, multiplex, passing |
|---|---|---|
| validity | collision check | average test only |
| states | yes | none for sync and passing |
| prime, composition, orbits, inverse, entry and exit | yes | missing |
| excited | yes | always false for sync and multiplex |
| canonical form | yes | none |

The gaps were bugs, not just missing features: `(6,6)(4,4)(2,2)` and odd sync
throws passed as valid, `<4p3|3p4>` failed the average test though it is
valid, and `<3|3>` counted 3 props instead of 6. Each came from code written
against one notation's layout of the throws.

## Decisions

### Every notation compiles to one pattern

`pattern` (`pattern.go`) is a siteswap as throws in time: a period in beats, a
number of hands, and for every beat and hand the throws made there, each with
its height and the hand it lands in. Analyses are written once against it.
Juggling Lab works the same way, compiling its notations into one multi-hand
pattern.

- **One time unit.** A throw of height `h` lands `h` beats later in any
  notation. A sync pair takes two beats, the second empty, so an odd sync throw
  lands when no hand throws and is caught by the same check as any collision.
- **As few hands as the notation needs.** One for vanilla and vanilla
  multiplex, two for sync, one per juggler for async passing, two per juggler
  for sync passing. Vanilla stays the one-hand model the state theory and the
  prime search rely on; two-handed async juggling is a matter of display and
  animation, not of the pattern.
- **An asterisk is spelled out.** `(4,2x)*` is `(4,2x)(2x,4)`: the mirrored
  half is added as throws, so nothing downstream needs to know about `*`.
- **A throw stays on its own side unless it crosses** (`x`), and with its own
  juggler unless it is passed (`p`), to the next one.

### The notation stays a separate layer

Parsing produces a `pattern` and remembers which notation it came from, so a
pattern prints back in the same kind of notation. `MultiHandedSiteswap` became
a thin layer over `pattern` step by step, each step fixing what the table above
lists, and was then removed: the parser builds the `pattern` directly, which
keeps its notation as written, so `(4,2x)(2x,4)` reads back as typed while a
pattern derived from it (a part, a rotation) is written afresh.

### Vanilla keeps its fast path

`VanillaSiteswap` keeps its own O(n) code, which the generator, the prime
search and the state graph depend on. Tests check the two agree: validation on
every throw sequence of up to 5 beats with heights up to 6, and every analysis
moved to `pattern` gets the same kind of check.

### The general state has a row per hand

A state is, for every hand, how many props land on each coming beat. With one
hand it is exactly the vanilla state. Ground and excited, prime (no state
repeats in a period) and composition (splitting at a repeated state) follow
from it for every notation.

A state is ground when its props land as early as they can: each hand
catches up to the pattern's multiplex size on every beat it throws on, and
the props fill those catches in time order. An odd number of props in sync
has two ground states, one per side. For multiplex the notion is loose and
kept only for consistency: 22 is the ground state of four props in a duplex
pattern, so `[33]33` counts as excited. A passing pattern whose jugglers
hold unequal numbers of props, like `<4|2>`, has no ground state.

### The canonical form is defined on the pattern

A pattern's canonical form is its shortest repeating block (KMP over beats),
in a canonical rotation. Rotations move by whole notation beats, a sync pair at
a time. Swapping the hands of a sync pattern gives the same pattern, which is
what the asterisk means, so `(4,2x)*` and `(4,2x)(2x,4)` share one form.

The rotation starts at the lowest state, states compared hand by hand and
each from its furthest beat down (the vanilla state's number for one hand),
and prefers higher throws where states tie, a multiplex before a single
throw. With one hand that is the vanilla rule, which a test checks. A
juggler's two hands count as a pair in either order when states are
compared, so a sync pattern and its mirror tie and the throws decide, the
left hand's first: `(6x,4)*` rather than `(4,6x)*`, `(4x,4x)(4x,0)*` rather
than `(4x,4x)(0,4x)*`, the way they are usually written. A pattern whose second half mirrors its first is written with an
asterisk; one whose half mirrors itself, like `(4,4)(4,4)`, is a repeat.

## Order of work

1. `pattern` and its collision check (done), and the prop count of passing
   patterns from it (done).
2. States on `pattern`: excited, prime and composition for every notation
   (#291) (done).
3. The canonical form on `pattern`, replacing the alphabetical rotation the
   multiplex generator uses (done).
4. Remove what `pattern` replaces: the duplicated multi-hand code (done:
   `MultiHandedSiteswap` is gone) and the rotation fallbacks kept for data
   stored before every notation was canonical.

## Alternatives considered

- **Keep two types and fill in the multi-hand analyses one by one.** Every
  analysis would again be written per layout, which is how the bugs above
  came about.
- **Model vanilla with two alternating hands.** Closer to how a cascade is
  juggled, but it doubles the period, breaks the vanilla state theory the
  generator and prime search are built on, and buys nothing an animation
  can't add.
- **One general type with no vanilla fast path.** Simpler, but the generator
  and the prime search enumerate millions of vanilla patterns, where the
  per-hand bookkeeping would cost real time.
