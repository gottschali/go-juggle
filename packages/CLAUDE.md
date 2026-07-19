# CLAUDE.md — @gojuggle/animator-*

Pure-core / renderer split is load-bearing: `animator-core` has no DOM/three/
React imports (convention, not CI-enforced -- keep it that way by hand until
it's worth the automation). `siteswap-core` is the one exception -- it wraps
the real Go siteswap engine (compiled to WASM, `pkg/siteswap`) via
`@gojuggle/siteswap-core`'s async loader, so it may touch DOM/Worker/WASM
globals, but never three or a UI framework. Parsing/validation/orbit *logic*
lives only in Go; new siteswap notation features are Go changes, not TS.
`animator-three` may use three but never react; `animator-react` is the only
package allowed to depend on react.

Choreography = event-attached control points (ANIMATOR_DESIGN.md §6); no
independent per-hand timelines. Prop orientation is its own pure channel
(`sampleOrientation` in animator-core, quat out) driven by
`FlightSeg.spin`; position sampling never depends on it. `CarrySeg.props`
is the multiplex-typing contract (single ball today). Engine changes must
keep the invariant suite
green: `animator-core/src/invariants.ts` (continuity, ballistic residual,
C1 carry velocity match, hand≡prop in carry, seamless loop, reach budget,
hand speed) plus
`animator-presets/src/matrix.test.ts`'s curated pattern×preset×dwell×tempo
sweep and `animator-react/src/oracle.test.ts`'s cross-check against the Go
siteswap engine. `checkSeamlessLoop` compares a *position multiset* across
balls, not per-ball-index equality -- a ball's own recurrence period is the
sum of its orbit's heights, which can exceed `loop.len`. `buildSim` never
throws on viability issues -- it returns the advisory `{sim, warnings[]}`
shape (frozen at M2, landed at M5): reach-budget, dwell-clamped, and prop-
collision `Violation[]`s folded in at construction time. `buildSim` takes a
required `tempo` (needed for the time-based collision check); reading it via
a ref rather than a live prop dependency is deliberate where the caller wants
smooth tempo scrubbing without rebuilding the sim (see animator-react's
`PatternAnimator`). `checkHandSpeed`/carryEval's silent tangent-damping-as-
warning stay unimplemented -- cheap follow-ups now that `tempo` flows
through, but nothing requests them yet.

Presets are data in `animator-presets` (no DB). `jl-hands.json` is re-exported
there but not yet wired into real `ChoreoFn` generators -- that's M4.
`jif-io` owns JIF parse/serialize (lenient in, strict out, advisory
warnings -- parseJif throws only on unparseable JSON) and the JL `hands=`
grammar (`parseJlHands`/`serializeJlHands`); `hands=` -> `EventChoreo`
conversion is M4. Walk/trace view is experimental and excluded from goldens.

Roadmap: M0 fallback embeds → M1 prior art → M2 packages (this split) → M3
tests → M4 choreography lib → M5 renderer swap-in; details in
docs/ANIMATOR_WORKPLAN.md (untracked, per-worktree copy) and
docs/ANIMATOR_DESIGN.md.
