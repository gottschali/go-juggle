# ADR 0015: Choreography rules

Accepted · 2026-11-26 · #366

Styles, reusable moves and individual edits share one ordered rule list.
The [compiler](../../packages/animator-core/src/choreoDoc.ts) resolves a
`ChoreoDoc` against a pattern and library into an `AnimationSpec`.
Keep playback settings separate.

An event and anchor identify a moment for both editor and timeline.
Anchor at catch, throw or a fraction of the dwell or empty interval.
Mirror coordinates so moves work on either hand.

Offsets add. For assignments, an event selector wins over a general one.
A selector with additional matching conditions wins over its subset,
so a left-hand 5 overrides all 5s. Otherwise the later rule wins.
Keep the source of each value for editing.

Apply [collision avoidance](../animator-review-triage.md) after resolving
rules so automatic adjustments respect explicit edits.
