# Packages

TypeScript libraries the web app (`apps/web`) builds on. Each is a pnpm
workspace package, imported by name (`@gojuggle/...`) from its TypeScript
sources: there is no build step.
Every package extends the root `tsconfig.base.json` and is linted by oxlint from the root `.oxlintrc.json`.

| Package | Purpose |
| --- | --- |
| `siteswap-core` | Loads the Go siteswap engine (`pkg/siteswap`, compiled to WebAssembly) in a Web Worker and calls it. All siteswap parsing and validation happens there, in Go. |
| `animator-core` | The animation engine, pure math: compiles a choreography (a `ChoreoDoc` of rules, `choreoDoc.ts`, ADR 0015) for a pattern into a spec of where and how the hands throw and catch, builds a simulation from the throw heights and that spec, and samples prop and hand positions over time. Also the juggler's body model (`body.ts`): human proportions, sized so the hands' home is where the presets centre their paths, which the renderer draws and the reach check measures against. |
| `animator-presets` | The built-in library (`LIBRARY`): styles, hand-made (cascade, factory, ...) and built from Juggling Lab's hand-layout tables (`data/jl-hands.json`) and patterns, and the modifiers (reverse, claw, ...), all as rules. `specFor` compiles the animator's settings against it. |
| `animator-three` | Renders a simulation with three.js: the juggler, props, traces, and the choreography editor's handles. Host apps pass their colors (`PropStyle.colors`, `ScenePalette`). |
| `animator-react` | `<PatternAnimator>`, the React component that puts the above together for a siteswap. |
| `jif-io` | The JIF format (served at `/jif`): its schema, parsing and serialization, and Juggling Lab's `hands=` notation. |
| `audio-tracker-core` | Hears juggling in audio: a small on-device model times each run from the microphone or a recording, and the run's tempo estimates its catches. Trained by `tools/audio-model`. |
| `audio-tracker-react` | The React binding for the audio tracker. |
| `video-tracker-core` | Tracks juggling balls through a video's detections (a two-mode IMM Kalman filter per ball, after Cozens and Godsill 2024) and fits their flights: throw and catch times, apex heights, throw values. Pure math; the detector and the video are the host's. Tested against clips synthesised from `animator-core`. |
| `video-tracker-react` | Runs the video tracker in the browser on a video element (`analyzeVideo`) and binds it to React (`useVideoTracker`). |

## Boundaries

- `animator-core` imports nothing that needs a DOM, three.js or React, so the
  engine stays testable and reusable on its own. `animator-three` may use
  three.js but not React; `animator-react` is the only animator package that
  depends on React.
- Siteswap facts (parsing, validity, orbits, ball counts) come from the Go
  engine through `siteswap-core`. A new notation feature is a Go change, not
  a TypeScript one.

## Engine invariants

`buildSim` never throws on a pattern it can't animate well: it returns
`{ sim, warnings }`, with the hand reach, dwell, prop collision, and arm
clearance problems as warnings. Where the hands cross, `buildSim` takes one
arm over the other (the hand that threw last goes over, moved up and
forward; the other goes under, and the pose raises or tucks the elbows to
match), since Juggling Lab's hand tables put every hand at one height and
depth. Arm clearance (`checkArmClearance`) poses the body over a cycle of the
hands' paths and reports each time the arms still meet, as some crossings at
long dwells or on other patterns than a preset's own do; the seeded trick
animations must be clear of it only once approved in the review. Engine
changes must keep these green:

- `animator-core/src/invariants.ts`: continuity, ballistic flights, C1
  joins between carries and flights, hands holding their props, a seamless
  loop, the hand reach budget, and hand speed.
- `animator-presets/src/matrix.test.ts`: those invariants on every preset
  over four patterns of different kinds (`PRESET_PATTERNS`) at the dwell
  range's ends, and on every test pattern with the cascade over dwells and
  tempos. Not their product: it took minutes and found nothing these miss.
- `animator-presets/src/golden.test.ts`: sampled positions for the same
  pairs at one dwell and tempo, so a change to the motion shows up as a
  reviewed snapshot diff.
- `animator-react/src/oracle.test.ts`: the engine's orbits against the Go
  engine's.

## Seeing the hands' paths

`animator-core`'s `handPaths` samples a sim's hands over one period of
their movement and `handPathSvg` draws them flat in one view (front, top
or side): solid while holding, dashed empty, a dot where a hand stands
still. The review page (Dev menu) shows the same as `HandPathPlot` beside the
animation. To look at them without a browser, name tricks or
pattern:preset pairs and read the SVG files written to `.hand-paths/`:

```bash
cd apps/web && HAND_PATHS=3balltricks/Box,441:millsmess HAND_PATHS_VIEWS=front,top pnpm exec vitest run src/lib/handPaths.debug.test.ts
```
