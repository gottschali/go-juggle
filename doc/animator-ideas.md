# Animator: ideas ledger

What the owner asked for or suggested for the animator and has not been
built yet, so that nothing is lost between sessions. Started on 2026-11-26
from the owner's "Animator Board" notes. The choreography model itself is
decided in `doc/adr/0015-choreography-model.md`; this ledger holds the
smaller tasks around it. Tick an item when it lands; add new ones at the end
of their section.

## Draft inventory

The draft includes the articulated rig and mannequin, ball grip and hand poses,
stacked and split multiplex, plain 2 holds and explicit `2T` tosses, the
rule compiler and move library, and the Library of Juggling review workspace.
The workspace can compare animations against reference GIFs, import GIF or JML
movement, edit with symmetry, preview moves on the current trick, inspect
events with rule provenance, attach remarks to events, and save review records.

The checked-in review data contains 175 entries: 61 approved, 75 marked wrong
and 39 unreviewed. There are 108 entries with a general comment, 59 with stored
movement and 43 with rules. Approval still comes from watching the animation.
The triage records the reasons for the original verdicts and identifies fixes
that need another viewing.

## Building the model (ADR 0015)

- [x] `ChoreoDoc`, `Rule`, `Selector`, `Op` types and the compiler to
      `AnimationSpec`; `buildSim` takes the spec in place of `ChoreoFn` and
      `ThrowStyles` (`animator-core/src/choreoDoc.ts`, 2026-11-27). Today's
      settings convert through `docFromSettings` (`docOf` in
      `animator-presets`); goldens unchanged.
- [ ] Compiler operations for dwell and spin. The `elbow` operation already
      controls the arm order, including switching on throws.
- [ ] Presets as library styles (rules per beat), from the hand-made ones,
      the `hands=` tables and the JML patterns. Golden tests updated once,
      reviewed, when the engine switches. Partly: `LIBRARY` holds every
      preset as rules per beat, sampled from its `ChoreoFn`; the presets
      are still written as functions.
- [x] `MODIFIERS` as library entries: reverse, crossed and mirror as
      transforms, inverted, claw and penguin as named poses.
- [ ] The wider hand pose (twist, flex, deviation, curl, grip) in the
      skeleton.
- [ ] Offsets in the hand's frame (out, forward, up), mirrored for hand 1.
- [ ] Keys at anchors (`catch`, `throw`, `{ in, t }`); `buildSim` times its
      via points by `t` instead of spacing them along the spline.
- [ ] Root track: `spin`, hand keys taken to world coordinates at catches
      and throws, a warning when a throw is too short for its spin.
- [ ] The stored animation: one `choreo: ChoreoDoc` on `TrickAnimation`, a
      migration converting stored rows, the server validating the new shape.
      A step built 2026-11-27: `rules` beside the old fields
      (`internal/service/choreo_rules.go`), in the URL as `rules`; the
      column's limit raised to 64 KiB (migration 00040).
- [ ] One URL parameter for the doc in place of `mods`, `choreo` and
      `throws`.
- [ ] Changing the pattern keeps per-beat and per-event rules whose period
      the new one is a multiple of, drops the rest and says how many.
- [x] `place` in the mirrored frame (x outward for the hand), so one rule
      serves both hands; conversions negate hand 1's x.
- [x] The `prop` selector.
- [x] Parameters declared by a library entry (number or choice, with a
      default), and rules that name them: `when` picks rules by a choice,
      `by` scales an offset or a circle by a number (2026-11-27).
- [x] Named positions in the library, as `place` strings. The move library
      has across, middle, acrosshigh, middlehigh and behind.
- [ ] The compiler's defaults, marked `default` in the spec: momentum
      through the dwell (no frozen holds), scoop by throw height, width by
      number of props, a 1 as a hand-off, the elbow hanging, multiplex
      props leaving together. One golden update, reviewed. Built
      2026-11-27, to review: a carry with no via point keeps a 10 cm
      handle however close its catch and throw (curve.ts), a 1's catching
      hand takes it 8 cm from the throw (choreoDoc.ts `handOffs`, not on a
      trick's own movement), the elbow's far pole lower and less out
      (skeleton.ts), stacked and self-thrown multiplex props without the
      sideways lean. Not built: width by number of props (wants a style
      parameter) and a deeper scoop for high throws beyond what the
      flight's speed gives. Held 2s (no flight) can still stand still.
- [ ] The avoidance pass after the rules, marked `auto`: arms over or
      under (touching allowed, depth before height), crossed hands closer
      together, crossing props parted in depth. Warnings on both hands, and
      a warning for a hand that jumps. Built 2026-11-27, to review: the
      arms' over and under 12 cm in depth and 11 up (was 8 and 14);
      `crossed` keeps 60% of a hand's width; flights that meet are parted
      6 cm forward and back (`partFlights` in sim.ts; 30 tricks collided,
      14 still do, those not flight against flight); a `jump` warning
      above 900 cm/s. Not marked `auto` in the spec yet: the pass runs in
      buildSim, after the spec, and moves points a trick's own movement
      set too. The one-sided warnings were the reach check looking at
      unused slots, fixed with the compiler.
- [ ] A start phase: the balls begin in the hands, then the throws start
      (the pattern does not begin mid-air).
- [ ] Events beyond throw and catch, such as a drop (a ball not caught and
      falling), to choreograph and show.
      Both tie to the video analysis: replay an analysed clip on a virtual
      juggler, with body movements taken from the pose. It could pick up the
      balls, arrange them in the hand, throw different things, then catch
      them and keep them in the hand or drop them.

## Editor

- [ ] Axis handles on the selected point, to move it along one axis only.
      Moving 3D points on a 2D screen gets messy.
- [x] Snap the view to front, side and top while editing, so a drag in the
      plane facing the camera (what it does now) moves in a known plane.
      Front, bird, frog and POV views exist; side does not. The side view
      (from the juggler's right) is in the Pattern Animator's camera button
      since 2026-11-27.
- [x] Review timeline synced with playback. Pick an event to inspect it,
      hover a rule to see the events it affects, and add remarks at an event.
- [ ] Bring the timeline to the Pattern Animator’s expert editor.
- [ ] Names for positions, to talk about where things move. A sketch of a
      grid (not fixed, only an idea): top row TL, TM, TR; lower row LL, L,
      M, R, RR. The grid and its names are open.
- [ ] Selecting a rule, a chip or a point jumps the animation to its moment
      and highlights it in the scene.
- [ ] An event's parts shown as one bar: catch modifiers, dwell path, throw
      modifiers, the way empty to the next catch. A hand pose can be set at
      any point of it ("show the palm").
- [ ] Per beat rows, each with "+ Add catch modifier"; several modifiers on
      one catch.
- [ ] Mark rules that overlap without one being narrower ("2 rules set the
      palm here, the later one wins").
- [ ] Going down a level says how many special events it removes before it
      removes them.
- [ ] A condition on a rule from the UI, such as "left hand only" or "every
      5".
- [x] A symmetry axis through the middle while editing hand movements. Most
      tricks are symmetric, so edit one side and the other mirrors it
      exactly. Switchable off, for the tricks that are not symmetric. Built
      as "Both hands as mirror images" in ChoreoEditorPanel (2026-11-27):
      the other hand's same slot takes the mirror image, a via the whole
      way it is on. "Right hand onto left" (and back) copies a whole side,
      mirrored and shifted as the pattern's two sides are (2026-12-03).
- [x] Clean up a user-provided path on offer: snap its points to a
      quantized grid, smoothen the curve. "Simplify" (simplifyChoreo) drops
      vias within 2 cm of the line between their neighbours and rounds to
      the centimetre; no smoothing beyond that.
- [ ] Draw a curve on a canvas (mouse or touch) and convert it to a curve
      usable as a movement.
- [ ] View the events separated by location (e.g. one hand), so a review can
      focus on what that hand does during a period and note it down.
- [x] Per-event moves in the review inspector, with a choice of this event,
      matching events on this hand or all matching events. "A slot per event"
      also gives each event points to drag in the movement editor.
- [ ] Expose the review inspector’s per-event editing in the expert editor.

## Library

- [x] Modifier icon toggles in the Pattern Animator; the review inspector
      offers a move grid with previews on the current trick.
- [ ] Add custom (full control).
- [ ] Save as modifier: an expert's edits become offsets from the style
      underneath, so they work on other patterns.
- [ ] Share a modifier with others ("found a useful one? contribute it").
      Another user's modifier is copied into the doc that uses it.
- [ ] Pin a modifier's version where a trick must never change.
- [ ] Diffing tricks (an advanced bonus): show where two look-alike tricks
      differ, such as Kara's Box and Bizarre Box, or most Shuffle tricks.
      Both on a timeline and as the two animations side by side.

## Modifiers

Today's reverse, crossed arms, mirror, inverted, claw and penguin carry over
with the model. Moves for chosen throws (`animator-presets/src/moves.ts`,
2026-11-27): crossunder, crossover, slam, tap, drag, split multiplex,
outside throw, circle (a loop in the dwell or the held prop's way,
outward or inward), catch at the peak, behind the back, Mills Mess throw
(a crossover), and the named positions across, middle, acrosshigh,
middlehigh and behind. Still to come from the review (group E of the
triage): columns with which one is outside (unclear what it should
change). The library now includes a hand-over of a 2 and circling round
another prop, using points relative to the other hand or a prop. A catch at the peak of a 3 at
tempo 4 is some 80 cm above its throw: right for the physics, too high for
the Cherry Picker, which needs lower throws (a faster tempo). New ones from the
notes:

- [ ] Outwards and inwards hand: an offset of the catch or throw.
- [ ] Refine and review the slam and claw motion. The library can already
      apply a raised palm-down throw, and the claw has an approach from above.
- [ ] Backcross: thrown from behind the back, the elbow routed out.
- [x] Behind-the-back move with the throw placed behind the body and the
      catch left in front. Review how it looks on Backcrosses.
- [ ] Overheads: catches and throws above the head, palm forward.
- [ ] 360: the juggler turns a full circle under a high throw.
- [ ] Later, with the leg and head tracks: under the leg, kicks, head
      balances.

## Reading Juggling Lab GIFs

The review page's Read the GIF (`apps/web/src/lib/gifChoreo.ts`, 2026-11-26)
reads a Library of Juggling GIF back into a movement: the balls' flights and
holds, the tempo from gravity and the juggler's size, the hands from the
beats and the arms, fitted onto the siteswap by `jmlToChoreo`. Of 25 tricks
tried, 18 read on the beat; Rubenstein's Revenge, 441 Mills Mess, Factory,
Yo-Yo, Mills Mess Shower and Fake Columns read off the beat.

- [ ] A baseline for every Library of Juggling trick: read each GIF and
      store the reading as the trick's default movement where it lands on
      the beat, then review from there.
- [ ] Fewer control points: one hold point per carry at most, only where the
      carry bends away from the straight line (the burst box and reverse
      factory get a clutter of points and corners). The editor's Simplify
      does it by hand; the reader itself still reads them all.
- [ ] The empty hand's way between a throw and the next catch, from the arm
      lines (the reader leaves it to the animator now).
- [ ] The tricks that read off the beat: find what each misreads.
- [ ] Reading is slow for long GIFs (Boston Mess, 132 frames, timed out once
      in the browser): a worker, or fewer pixels.
- [x] Read the GIF in the app, not only in the review story: the review is a page in the app's Dev menu since 2026-12-05.
- [ ] A siteswap classifier: people upload an old animation they no longer
      know how they made, and get its siteswap and movement back (an idea).
- [ ] Review comment history in the review page: once feedback is
      addressed, show a trick's previous comments and allow adding newer
      ones (today a trick holds one comment).

## Sharing

- [ ] Offer the animator as embeddable, so other projects (maybe the
      juggling wiki) can embed it. A bonus feature. Owner (Dec 2026): a
      "Copy embed snippet" button in the animator that gives an `<iframe>`
      of a chromeless route (pattern, choreography and settings in the URL,
      as the share link has them), ready to paste into another page.

## Review feedback to look at together

Remarks from the review, collected to look at as a whole rather than one by
one (fixing each on its own risks overfitting and going back and forth).
Some may need choreography features the model lacks (ADR 0015).

- [ ] Broken box: the vertical distance between the balls looks too high.
- [ ] Burst box: the movement is fine, but the heights look asymmetric: one
      side right, the other a little too high. A mess of control points and
      odd paths (read from the GIF).
- [ ] Reverse factory: the carrying hand on top has a corner in its path and
      first goes up too high.
- [ ] Mills Mess: with the arms going one over the other the orbits split
      into higher and lower ones. Maybe more of the separation should be
      depth than height, with the arms allowed to touch.

The heights above were partly the arms' over and under: since 2026-11-26 an
arm goes over only as far as the arms would otherwise come too close, so
crossings whose arms pass apart keep their heights. Check these again.

## Open questions

- [x] Selecting an event by the throw it catches, not only the one it
      makes (a claw on every caught 5): the `caught` selector
      (2026-12-03).
- [ ] Passing: rules per juggler beyond the `juggler` selector field.
- [x] Circle motions need a notion of clockwise and anticlockwise, and a
      definition of what it is relative to: the viewer from the front, or
      the juggler's own view. Decided in ADR 0015: `outward` and `inward`
      in the hand's own frame.
- [x] Points relative to the prop's peak, another prop or the other hand
      (ADR 0015, left open): `rel` on place and via, `round` on a circle
      (2026-12-03). One pass: a point measured from another such point
      takes where that one would have been. Only ways with such a point
      are timed by their anchors; timing every way by its anchors (the
      item under "Building the model") would change every trick.
- [ ] The start before the cycle and drops (ADR 0015, left open).

## Blog post ideas

- [ ] Juggling Lab did not show how many balls are in a hand (multiplex).
- [ ] Wrong or confusing Juggling Lab siteswaps, such as the inverted shower
      listed with siteswap "3". Also the invalid ones from the owner's mail.
- [ ] The GIF import idea, and how it failed for some tricks, e.g. shuffles
      horribly (fun examples of twitching).
- [ ] "Natural" things that happen when juggling but not necessarily when
      animating. E.g. some presets had uncanny values where the ball was held
      completely frozen.
- [ ] Using these GIFs as a gold standard may not be a good idea: they were
      probably modelled from recordings too, and might not have captured the
      trick perfectly.
