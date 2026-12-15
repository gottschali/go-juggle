# PRIOR_ART.md: M1 extraction results

Deliverable of ANIMATOR_WORKPLAN.md M1. Sources are shallow clones under
`references/repos/` (gitignored): gunswap `a01d1bc`, jugglinglab `f05ebdf`,
passist `c2031c0`. Companion artifacts: `data/animator/presets/jl-hands.json` (+ extractor),
`data/animator/fixtures/jml/`, `data/animator/fixtures/jif/` (+ extractor).

## gunswap (TS simulator, ~1.9k LoC)

### Dwell path input grammar (`DwellPath.ts`, `DwellPathSnapshot.ts`)

Per-toss dwell paths separated by `).`. Each path is a list of snapshots
`(x[,y[,z[,{ax,ay,az,angle}]]])` in cm (divided by 100 to meters), with an `e`
marker splitting held snapshots from empty-hand snapshots. Missing y/z default
to 0; missing rotation defaults per prop type (club `{4,0,1,PI/2}`, ring
`{0,1,0,PI/2}`, ball identity). Rotation is axis-angle per snapshot, not a
quaternion despite the vec4 type.

### Carry construction and the velocity-scaled end tangents (`Bezier.ts`)

The carry is a chain of cubic Beziers through the snapshot positions. The two
outer control points encode catch/throw velocity; this is the M4 extract:

```text
C_first = P_0   + v_catch * s_catch + normalize(v_catch) * 0.1
C_last  = P_end - v_throw * s_throw - normalize(v_throw) * 0.1
```

with hardcoded scales `s_catch = 0.01`, `s_throw = 0.015` (`Pattern.ts:367`)
and a fixed 0.1 m directional nudge so direction survives even at scale 0.
Interior joins: the entering control point is the reflection
`c0_i = 2*p_i - c1_{i-1}` (this is what makes the chain C1); the exiting
control point comes from a chord-midpoint construction weighted by segment
lengths (a Catmull-Rom-flavored tangent estimate).

For a true velocity match (what M4 should do instead of gunswap's constants):
a cubic Bezier has `B'(0) = 3*(C0 - P0) / dt`, so the scale must be
`dwellSegmentDuration / 3`, not a fixed 0.01. gunswap's own `matchVelocity`
flag is an unimplemented TODO upstream.

Caveats, don't copy: the curve is sampled at fixed steps of 0.02 in parameter
space and indexed by `floor(t * n)`; no arc-length parameterization, so speed
along the carry is an artifact of control-point spacing. Also
`adjustDwellPathSnapshotByHandAndJuggler` (`DwellPath.ts:81`) applies body
rotation by mutating `x` first and then computing `z` from the already-rotated
`x`; broken for any nonzero body rotation.

### Flight solve (`TossPath.ts`)

Closed-form, same parabola we use: x/z linear from start to end position,
`y(t) = y0 + (dy + g*T^2/2) * t/T - g*t^2/2` with g = 9.8, plus the matching
analytic velocity. Cross-check confirms our solver; nothing to change.

### Parsing answers (`SiteswapRegex.ts`, `Siteswap.ts`)

- Grammar is one big regex per construct: toss
  `[\da-o]x?A?(P\d?)?(C{...})?(T{...})?(B{...})?(S{...})?(D{...})?` (letters
  = passing target, catch/toss style, bounce, spin, dwell override),
  multiplex `[...]`, sync `(a,b)`, pass `<a|b>`.
- Sync: `(a,b)` splits on the comma to explicit Left/Right tosses. After every
  sync beat a `(0,0)` beat is spliced in "to prevent the halving issue",
  i.e. sync notation consumes two beats per throw pair, same convention our
  parser uses.
- `*` shorthand: repeat the pattern with each pair reversed,
  `(6x,4)* -> (6x,4)(4,6x)`.
- Multiplex: every toss inside `[...]` becomes a separate Toss on the same
  beat and hand.
- Passing: `<a|b>` per-beat; shorthand `<33|33>` expanded to
  `<3|3><3|3>` first. Async tosses get `Hand.Any`, resolved by alternation
  later.
- Anti-pattern confirmed: the left hand is the right hand with `x *= -1`
  (no independent hands). We keep independent hands.

## Juggling Lab (Kotlin Multiplatform after the rewrite)

Layout as predicted:
`composeApp/src/commonMain/kotlin/org/jugglinglab/{curve,jml,notation,path}/`.
Pattern data still at `patterns/*.jml`.

### `hands=` MHN table grammar (`notation/MhnHands.kt`)

- `(...)^n` repeats expanded first (`jlExpandRepeats`), `<>{}` stripped,
  jugglers split on `|` or `!`, beats split on `.` outside parens.
- Each beat is a token list: `(x[,z[,y]])` coordinates (cm, input order is
  x, then height z, then front/back y; parts 2 and 3 are swapped into the
  JML frame), `-` = null placeholder (interpolated later), `t`/`T` marks the
  throw (must be first), `c`/`C` marks the catch position index. Defaults:
  throw is index 0, catch is the last coordinate. `basic_solo.jml` never uses
  the explicit `t`/`c` markers.
- Left hand mirrors x (`c.x = -c.x` at every consumption site in
  `MhnPattern.kt`). Tables are authored for the right hand.

### Timing semantics (`MhnPattern.kt` step 3, `SiteswapPattern.kt:612`)

For the throw on siteswap beat `b`: `handsBeat = b mod period` (+1 for the
right hand in sync throws). The throw event takes coordinate index 0 of entry
`handsBeat`. The catch before that throw reads entry `(handsBeat - 2) mod
period` at its catchIndex; "-2" because an async hand throws every other
beat. Extra coordinates after the catchIndex are spaced evenly in time between
catch and throw; extra coordinates between index 0 and the catchIndex are
spaced between throw and the next catch. This maps 1:1 onto our
event-attached control points model (ANIMATOR_DESIGN.md §6): entry b index 0
-> throw event CP, entry b-2 catchIndex -> catch event CP, the rest are
interior CPs with implied uniform timestamps.

### `data/animator/presets/jl-hands.json`

123 hand layouts extracted from `patterns/basic_solo.jml` by
`data/animator/presets/extract-jl-hands.mjs` (title, pattern, dwell, bps, raw string, and
the parsed per-beat structure in the JML frame). Spot checks: Standard Mills
Mess is `(-25)(2.5).(25)(-2.5).(-25)(0).` exactly as the workplan predicted,
and the table includes False Shower (Windmill), Robot (Machine, Factory),
Chops, Rubenstein's Revenge, Boston Mess, 5-ball variants, etc. This replaces
the prototype's untuned Mills Mess table in M4.

### `packages/animator-presets/data/jl-jml.json`: patterns written event by event

A `hands=` table is only where a JML pattern starts: the patterns Juggling Lab
lists as `notation="jml"` were then moved event by event (positions and
times), and some exist only that way (Clawing 423, Clawed box). 30 of the 33
in `basic_solo.jml` and `basic_how to.jml` are copied as JML text by
`extract-jl-jml.mjs`, with the siteswap each one is fitted onto (Martin's
`<basepattern>` runs its parameters together, so it is given; Around the
Pair, Shakespeare Shuffle and Simple Multiplex name none and are skipped).
`@gojuggle/jif-io`'s `jml.ts` reads one: the symmetries make the other
hand's events (mirrored, half a loop later) and the next loops', and the
events are fitted onto beats, since our choreography has one event per hand
per beat. The fit chooses how many siteswap periods the loop holds (the
Yo-Yo's holds two), the time of beat 0, and which JML hand is our hand 0
(Juggling Lab gives a sync pair's first throw to the left hand, our engine
to hand 0, so a sync pattern comes out mirrored), so that throw events land
on throwing beats with flights matching their heights. Unedited patterns fit
exactly; hand-edited ones (Burke's, Clawing, Rubenstein's) keep throws a
fraction of a beat off the grid. A beat with no throw event (a held 2, a 0)
takes the hand's position at its time. Times between events are not kept:
our via points are spaced evenly.

### Curves (`curve/SplineCurve.kt`) vs our centripetal Catmull-Rom

JL does not use Catmull-Rom. Each hand path segment is a cubic with four
boundary conditions (endpoint positions + endpoint velocities); the interior
velocities are solved globally per orbit by minimizing rms hand acceleration
(default), rms velocity, or a hybrid; a tridiagonal linear system. A
"natural catch" constraint forces the hand velocity at catch to be parallel
to the landing prop's velocity. Consequence for M4: our local centripetal CR
tangents are fine for interior CPs, but the catch/throw end tangents should be
velocity-matched (gunswap formula with the dt/3 scale); JL's global
rms-acceleration solve is the upgrade path if carries still look mechanical.

### Symmetries as oracles

`<symmetry type="delay" pperm="(1,3,2)" delay="..."/>` states that the
pattern repeats after `delay` seconds with prop paths permuted by `pperm`;
`type="switchdelay"` adds juggler/hand relabeling (`jperm="(1,1*)"` = same
juggler, hands swapped).

**Correction (M3, from the JL source):** the M1 claim that "`pperm` cycles
are exactly our orbit decomposition" was wrong. The delay window is the MHN
period, and for *odd*-period vanilla async patterns `SiteswapPattern.kt`
doubles the period (`switchrepeat`, so the repeat also swaps hands) —
`delay` then covers d = 2 traversals of the n-beat pattern (even n: d = 1).
Per traversal each orbit group with k balls advances its balls one step (a
k-cycle); `pperm` is that permutation to the d-th power, i.e. each k-cycle
splits into gcd(k, d) cycles of length k/gcd(k, d). Concretely: 423's
2-ball orbit *squares away* under doubling, so its pperm is the identity
`(1)(2)(3)`, not `(1,2)(3)`. Verified against all 6 vanilla-async fixtures
by `packages/jif-io/src/pperm.test.ts` (cycle-length multisets; exact
labels depend on JL's path numbering, which we don't reimplement).

### `data/animator/fixtures/jml/`

15 standalone JML docs extracted by `data/animator/fixtures/extract-jml-fixtures.mjs`,
chosen to cover the feature matrix: symmetries + pperm (flash-333355500),
hand-edited events over a basepattern (eating-an-apple), holds (yo-yo),
one-handed (two-in-one-hand-tennis), big carries (burkes-barrage,
rubensteins-revenge), claw catches (clawing-423), multiplex (simple-multiplex,
multiplex-54-2022), multiplex+sync (martin), per-prop colors
(highlighted-balls), bounce (bounced-yo-yo, bounce-sync-4b2), sync (sync-44,
sync-6x4-star). No JML-notation passing fixtures exist upstream
(basic_passing.jml is all siteswap strings); multi-juggler JML fixtures are
an M-later concern.

## passist (Svelte + three.js, reference JIF impl)

### `src/lib/jif.mjs` (490 LoC): normalization model

`Jif.complete()` returns `{jif, warnings}` and never throws; the same
advisory-warnings contract we froze for `buildSim` in M2. Notable defaults:

- Jugglers placed on a circle of radius `1.2 + 0.2 * nJugglers` meters,
  `lookAt` the origin (solo: origin, looking down +z). 2-element positions
  are taken as [x, z] at height 0. Default names are Excel column letters.
- `repetition = {period, limbPermutation, propPermutation}`; malformed
  permutations degrade to identity with a warning. `generateThrows`
  iterates repetitions composing the permutations; loop length is
  lcm of permutation cycle lengths.
- Prop assignment when `throws[].prop` is missing: simulate limbs with a
  min-heap of pending catches ordered by time; earliest catch frees its prop
  for the next throw from that limb. Structurally the same as our orbit
  walk; usable as a second oracle.
- Malformed throws (bad types/ranges) are filtered with a warning, then
  sorted by time.

### `src/lib/animation.mjs`; the dwell clamp (line ~414) and more

`DwellCurve` is a single cubic Bezier catch -> throw whose control offsets
are the full velocity-scaled tangents, damped to stay within arm's reach:

```text
maxDist = upperArm + lowerArm - 0.4*hu   // = (1.7 + 1.0 - 0.4) * 0.21 = 0.483 m
offset  = damping(|v * duration| / maxDist) * maxDist, along normalize(v)
damping(x) = x                          for x <= 0.5
           = 1 - e^(ln(0.5) + 1 - 2x)   for x > 0.5   // C1 at 0.5, saturates at 1
```

Body scale is a "head unit" system: `hu = 0.21` m, height 8hu, shoulder width
2hu, shoulder height 6.67hu, upper arm 1.7hu, lower arm 1hu, hand 0.8hu.
Adopt per the workplan: reach violations become an engine validation warning
plus an M3 per-preset reach-budget test (we warn rather than silently damp).

`DwellCurve` also carries a prop rotation channel: spin axis lerped from
catch axis to throw axis, angle on its own cubic Bezier with the intermediate
control point damped to a max delta of pi; prior art for M4's quat control
points. `ThrowCurve` is linear x/z + ballistic y, same as ours and gunswap.

### `static/api/examples/*.jif` -> `data/animator/fixtures/jif/`

All four examples copied verbatim (531, 6x4, holy_grail, swinging_door;
solo sync, passing with limb permutations, multi-juggler placement).
Gotcha: `6x4.jif` contains trailing commas, so upstream "reference" JIF is
not strict JSON; jif-io needs a lenient parser (or JSON5) for real-world
files, and round-trip tests must not assume byte equality. Also, the example
prop palette (`#c0392b`, `#0c0d5d`, ...) is where the M0 prototype's
`PROP_COLORS` came from; that list is now replaced by the shared theme
palette (`propColorResolved` in `frontend/src/lib/orbitColors.ts`).

## Regenerating the artifacts

```sh
node data/animator/presets/extract-jl-hands.mjs   references/repos/jugglinglab
node packages/animator-presets/data/extract-jl-jml.mjs references/repos/jugglinglab
node data/animator/fixtures/extract-jml-fixtures.mjs references/repos
```
