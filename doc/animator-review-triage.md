# Library of Juggling animation review: triage

Taken on 2026-11-27 from the review in
`internal/builtin/data/libraryofjuggling-animation.json`: 174 tricks, 60 right, 76 wrong, 38 not
reviewed yet, 109 with a comment. The remarks are grouped by cause, not by
trick, so one change answers many of them. Each group says where it lands in
ADR 0015 and which step of the plan at the end takes it.

The current counts and review tooling are in [the ideas ledger](animator-ideas.md).

Two comments stop mid-sentence: Grace ("The 3 orbit is just") and Symmetric
Georgian Shuffle ("The 3 is").

## A. Data fixes (no new feature)

| trick | fix |
|---|---|
| Burke's Slam | siteswap `52512*` to `52512` |
| Inverted Shower | siteswap `3` to `51`, the 1 inverted |
| Five Ball Half-Shower | `73, 5, or (6x,4x)` does not parse; split into one trick per siteswap |
| Bizarre Box | a 4x switches sides where the GIF's 4s are all vertical: check the siteswap |
| Arches (4 balls) | the GIF's balls are far apart at the top: check the siteswap |
| Half-Shower (preset `halfshower`) | the preset does the special throw with both hands; only one should |
| Juggler's Tennis (preset `tennis`) | the preset freezes at the catch; the hand edits are right, drop the preset |
| Burke's Barrage (preset `burkes`) | the preset looks made for plain 423; the GIF reading is closer |
| Luke's Shuffle | the preset does not apply right; the GIF reading is good |

## B. Presets that should be one generic style

The owner wants fewer, wider styles, not one per trick:

- Mills Mess for any number: 534 Mills Mess, Four Ball Mills Mess.
- Reverse as a modifier on the cascade/fountain style: Reverse Cascade,
  Reverse Fountain, Five Ball Reverse Cascade. The cascade style may need a
  name that also fits fountains ("Standard"?).
- Half-Mess for 3 and 4 balls; a half-shower helper for 3 and 4 balls.

ADR: "presets as library styles" plus a selector (`{ hand: 1 }` for a half-
anything). Step 1.

## C. Engine defaults: how a hand moves when nothing says otherwise

These change every trick, so they go in together, with one golden update.

1. **No frozen holds; momentum through the dwell.** Boston Mess, Cherry
   Picker, Juggler's Tennis, Four Ball Stacked Box, Box (the 2x stops dead).
   The hand should keep going a little in the direction the prop arrived and
   wind up toward the throw.
2. **Scoop depth grows with the throw's height** (Five Ball Shower), **width
   grows with the number of props** (Six Ball Fountain; the owner widened it
   by hand).
3. **A 1 is a smooth hand-off**, not a throw (441 and 531 Mills Mess).
4. **Elbows down by default**, not out to the side (Chops, Fake Columns).
5. **Multiplex flights**: stacked props should share their peak's x (Five
   Ball Stacked Multiplex Cascade); a split multiplex's 2T should go up a
   little, not get pulled in like a magnet (Five Ball Split Multiplex
   Cascade).

ADR: not covered. The ADR says what rules set; it says nothing about the
path between keys that no rule sets. Needs a sentence: where the dwell has no
keys, the path's tangents follow the prop's velocity at catch and throw, and
the depth scales with the throw. Step 2.

## D. Collisions

**Arms against arms**: Crossed Arm Shower and Reverse Crossed Arm Shower
("goofy"), Mills Mess (arms collide in the middle), Four Ball Mills Mess
(gone with less dwell), Reverse Mills Mess (the preset is clean, Mills Mess
plus Reverse is not), Gilligan's Box, Underarm Box (one side), Martin (throw
the 6 as columns?), Broken Box (the shoulder dislocates reaching across).
Crossed arms in practice: catch and throw closer together, the two levels
close in height, the arms allowed to touch (see the ledger's Mills Mess
item).

**Props against props**: Swap Box (the GIF reading fixed the swap; make it
the default whenever two 2x cross at once, with the separation axis as a
choice), Shuffle-Switch's (2x,2x), Rainbow Cross / Four Ball Rainbow Cross /
Wimpy (crossing throws need a little vertical separation at the top: a
reusable "wimpy" avoidance).

**Warnings**: Column Over Var shows them on one side only (deduped for
symmetry?); Bizarre Box's glitch and Extended Box's sudden jump to the middle
should raise one (a hand speed spike); Flying Disco Drop, Switched Box, True
Box have some left.

ADR: not covered. Proposed decision: avoidance is a compiler pass after the
rules, writing `elbow` and `offset` values with provenance "auto", which any
user rule overrides. Step 3.

## E. Vocabulary: modifiers the tricks keep asking for

Ordered by how many tricks each unlocks. Each is a library entry (a macro of
ops), applied with a selector.

| modifier | tricks | ADR fit |
|---|---|---|
| **Crossunder / crossover throw** ("often appearing"): thrown from the other side, under or over the other arm, often as a column | Crossunder, Reverse Crossunder, Kato's Crux, King of Hearts, Kingston Shuffle, Follow, Matt's Mess, Underarm Shower, Icelandic Shuffle, Rubenstein's Revenge, Kraken, Buffalo Shuffle, Davenport Shuffle, Maka's Mess, Luke's Lobotomy, Georgian Shuffle | `place` + `elbow: over/under` at the throw |
| **Slam**: palm down from above the shoulder | Arrow of Asai, Boston Shuffle, Burke's Slam, Shuffle, Luke's Shuffle, N-Box, Peter's Shuffle, Inverted Shower | ledger item; claw `pose` + `via` from above |
| **Split multiplex** (`'side'` exists but the tricks don't set it, and some need it on one multiplex only) | Buffalo, Davenport, Forklift, Georgian Scuffle, Georgian Shuffle, Symmetric Georgian Shuffle/Scuffle, Singapore Shuffle, Lisa | `multiplex` op with a selector |
| **Stacked multiplex placed** (crossed side, crossed under) | Arrow of Asai, King of Hearts, Kingston Shuffle, Five Ball Multiplex Columns | `multiplex` + crossunder |
| **Catch at the peak / from above** | Cherry Picker, Hands of Time (2x), Grace (the 1), Luke's Lobotomy, Buffalo, Davenport | **gap**: a position relative to the prop's flight (its peak) |
| **Reverse / outside throw on chosen throws** | Juggler's Tennis (one orbit), Column Box Var, Column Show Var (4x outside over the others), Half-Shower, Four Ball Half-Shower, Reverse Infinity (not on the (4,4)) | `transform: reverse` with a selector |
| **Reverse of the hand's movement** (caught crossed, uncross, throw) | Reverse Crossunder | `transform: reverse` must swap vias and elbows too (it says so) |
| **Crossed arms, which arm on top, switching** | Crossed Arm Cascade, Frantic Cascade (switches every throw), Singapore Shuffle, Crossed Arm Factory, Alex | `transform: crossed` + `elbow` per beat |
| **Columns: which one is outside** | Columns, The W, Kato's Crux, Four Ball Rainbow Cross, Martin | a parameter of the columns style |
| **Mills mess throw, per throw** | Matt's Mess (the third 4x), Mills Mess Shower (all but the middle), Maka's Mess | Mills Mess as rules per throw, not only a style |
| **Factory drag**: caught at shoulder height, dragged across in one motion, dropped | Factory, Crossed Arm Factory, Zebra Factory, Relf's Factory, Boston Shuffle, Burke's Slam (the 2s) | `via` keys at dwell anchors |
| **Circle around a prop** ("an element we'd like to add to other tricks") | Relf's Factory, Peter's Shuffle, Jeanne, Forklift, Rubenstein's Revenge (flourishes) | **gap**: a path relative to another prop; plus the open question of clockwise |
| **Switch / hand-over of a 2** | Alex (arm goes round, catches below), Bizarre Box (2T over the crossed arm: "the essence of the pattern"), Al's Slide, Kato's Crux | `via` + `elbow`; maybe relative to the other hand (**gap**) |
| **Tap**: a quick catch at shoulder height, then dropped | Georgian Scuffle, Icelandic Shuffle, Kraken | macro: high `place` + palm-down release |
| **Behind the back**: throw point behind, catch in front | Backcrosses | ledger item |
| **Inverted on chosen throws** | Inverted Box (the 2x only), Inverted Shower (the 1) | named `pose` with a selector: falls out of step 1 |
| One-offs | Yo-Yo (hand on top of the ball), Threaded Box (the threading), Levels (2x from high down, brought up by a 4) | last |

## F. Editor limits the review ran into

- Editing a dwell path in the UI (Cherry Picker: "I see how I could move the
  control path but not how to edit such a path").
- One slot's path shared by props that need different ones (Crossunder: the
  third ball should stay in the middle). The ADR's per-event rules solve it.
- Symmetry: Gilligan's Box, Kara's Box, Bizarre Box, Underarm Box and Luke's
  Lobotomy are right on one side and wrong on the other. A symmetric edit (or
  "mirror this side") would fix all five. The ledger has the symmetry axis.
- Too many control points (Burst Box; in the ledger).

ADR: the Expert level. **Gap** for symmetry: `place` is body-frame absolute,
so one `place` rule cannot serve both hands; a symmetric edit needs a mirrored
place (x measured outward, like `offset`).

## G. Reading the GIF

- Fails or does not help on shuffles: Boston, Buffalo, Davenport, Peter's,
  Singapore ("virtually all the shuffles").
- "Time outside the timeline": Shuffle (51), Shuffle-Switch.
- "No torso found": Four Ball Stacked Box.
- Wrong or jittery: Takeouts (completely off), Penman's Box (chaotic after
  one good carry), Harrison's Hang (a small circle in the hold), Kato's
  Crux, Levels (second half), Threaded Box, Extended Box, Frostbite.
- Worked well: Inverted Box, Luke's Shuffle, Four Ball Columns, The W, Swap
  Box, Burke's Barrage, Chops, Columns, N-Box, Rainbow Cross.

Independent of the ADR. A jump filter (C/D's speed spike) and a "mirror the
good side" step would fix several readings at once. Can run in parallel.

## H. To look at, not to change yet

- Heights look different from the GIF: High-Low Cascade (4x higher), Shuffle-
  Switch (the GIF's throws all one height), Arches. Juggling Lab may scale
  heights differently; check before changing ours (ADR 0007).
- David's Dilemma: the GIF switches sides, the notation is one-sided; ours
  is right.
- Frostbite: "not quite but hard to pinpoint".
- The GIFs as a gold standard (blog idea in the ledger).

## Changed since the review, to look at again (2026-12-03)

Their `reviewed` stays false until someone watches them again.

- Engine, every split multiplex: the left hand held its props mirrored the
  wrong way, so its crossing prop went over the one beside it. Buffalo,
  Davenport, Georgian Scuffle and Shuffle, Symmetric Georgian Scuffle and
  Shuffle, Singapore, Ripley's Rainbow, Forklift, Lisa, Five Ball Split
  Multiplex Cascade. Their collision warnings are gone, and the 2T no
  longer moves front to back (the "magnet").
- Engine, flights that meet: the closest pairs are parted first, and a
  rule can part them in height (`part`, the `wimpy` move).
- Data: Burke's Slam is 52512 (the 1 slammed); Inverted Shower is 51 (the 1
  inverted, the GIF movement dropped since it was drawn for 3);
  Juggler's Tennis keeps the owner's movement without the `tennis` preset;
  Crossed Arm Cascade is the `crossed` modifier instead of hand-edited paths.
- Rules: Rainbow Arches (wimpy), Four Ball Rainbow Cross (columns near the
  middle, the crossing pair wimpy from outside), Crossunder (the lone 4x
  from the middle), Matt's Mess (crossunder pair, the lone 4x a Mills Mess
  throw), Reverse Crossunder (the pair caught across, arms crossed),
  Follow (the 4 a crossunder), Column Show Var (the 4x outside), Hands of
  Time (the 2x caught at its peak, the 4x on the far side), Luke's
  Lobotomy (caught in the middle, 4x over, 2T under and caught at its
  peak). These use a new selector, `caught`: an event by the throw it
  catches.
- Points measured from what moves (2026-12-03): a `place`, `via` or
  circle can be measured from the other hand, the event's prop or the prop
  the other hand threw last. New moves `circleround` and `handover`.
  Peter's Shuffle's 2 circles round the other hand's prop (rough at its
  tempo of 6: the hand jumps in places); Relf's Factory's 2 does the same
  on top of the GIF movement; Kato's Crux's 2x is handed over (its
  collision is gone); Rubenstein's Revenge has its 5 thrown crossunder and
  the 2s looping (circling a prop there reached too far, so a plain loop).
  Alex, Bizarre Box and Al's Slide still wait: their comments need more
  than a hand-over (an arm going round, crossed arms throughout).
- After the owner's answers (2026-12-03): Frantic Cascade with the
  thrower's arm on top (`switcharms`, crossed arms now switch); Five Ball
  Half-Shower split into 73 and (6x,4x) (sync); Bizarre Box's right hand
  mirrored onto the left; Cherry Picker picked by the upper hand, from
  above and higher; Alex with crossed arms, the first 4x reversed and the
  second thrown from the shoulder; Al's Slide's 2x caught at the
  shoulder. Arches checked against the GIF: its hands throw together and
  the pair meets over the head there too, so (4x,4x) stands.
- Already built in the earlier steps and not yet watched: the 1 as a
  hand-off (441 and 531 Mills Mess), hanging elbows (Chops, Fake Columns),
  no frozen holds (Four Ball Stacked Box, Cherry Picker), the arms' over
  and under (Mills Mess).

## Plan

0. **On this branch, now**: commit the review data and the ledger; group A's
   data fixes. The 38 unreviewed tricks wait until most of the ADR is built
   and the wrong ones are fixed (owner, 2026-11-27).
1. **The ADR's model, at parity**: `ChoreoDoc`, compiler, spec, `buildSim`
   reading it; presets as library styles, with group B's consolidation and
   the half-shower fix. Golden update once, reviewed. Inverted-on-chosen-
   throws comes free.
2. **Engine defaults** (group C), one golden update, one review pass over
   every trick.
3. **Collisions and warnings** (group D), as the "auto" pass.
4. **Vocabulary** (group E) in the table's order: crossunder/crossover,
   slam, split/stacked multiplex placement, selected reverse, crossed arms
   on top, columns outside, mills throw, drag, tap, then the ones with gaps
   (peak catch, circle around, hand-over), then the one-offs.
5. **Editor** (group F): per-event editing and dwell keys come with the
   Expert level; symmetric editing once `place` can mirror.
6. **GIF reader** (group G): in parallel with any step.
7. **Re-review** the wrong ones; the shuffles last, since they need most of
   step 4.

## Changes to ADR 0015 this suggests

Applied on 2026-11-27 (1, 2, 3, 5 and 6 as decisions, 4 as a left-open
point), with the ledger's model-level ideas folded in alongside.

1. Default paths: where no rule sets a key, the dwell's tangents follow the
   prop's velocity, its depth the throw's height, its width the number of
   props (C).
2. Collision avoidance: a pass after the rules, values marked "auto",
   overridden by any rule that sets the same value (D).
3. A symmetric `place`: x measured outward from the middle, so one rule
   serves both hands (F).
4. Frames beyond body and hand: relative to the prop's flight (its peak),
   to another prop, to the other hand (E's gaps). Could stay an open
   question until step 4 reaches them.
5. Parameters on library entries: columns outside, separation axis, circle
   direction. The ADR has `params` on `ModRef`; say what they may be.
6. Optionally an `orbit` selector, as sugar for the `beat` selector that
   picks one prop's throws (Juggler's Tennis, Column Box Var).
