# Video Tracker: ideas ledger

What the owner asked for or suggested for the Video Tracker and has not
been built yet, so that nothing is lost between sessions. Collected on
2026-11-15. Tick an item when it lands; add new ones at the end of their
section. What the tracker cannot do yet for technical reasons is in
`packages/video-tracker-core/README.md` under Known gaps.

## Video tools

- [x] Crop in space automatically: look only at the part of the picture
      where something moves (`movingRegion`).
- [x] Crop in space by hand: a Crop button under the video, then a drag
      over the picture. It takes the place of the part found by what
      moves. Not yet: showing the automatic part as the suggestion.
- [x] Let the user pick the balls' colour (optional): Pick a ball, then
      a click on one in the paused video. Their size is still taken from
      the flights.
- [x] Crop in time: cut off what comes before the juggling starts and
      after it ends. Start here / End here next to Crop take the video's
      current time; the analysis reads only that part, in the clip's own
      times. Not yet checked in a browser.

## Throw detection

- [ ] 6 ball async shower: hand crossing throws were reported that never
      happened, and values from 4 to 9 for throws that were consistent in
      height and timing. A shower has 1s, which are not flights and are
      not detected.
- [ ] Siteswap inference: many of the value combinations the tracker
      reports cannot be a siteswap, yet the juggling goes on, which is a
      contradiction. Fit the nearest valid pattern and flag what
      contradicts it.
- [x] Siteswap input: let the user say what the pattern is, and compare
      the clip against it. Done for the comparison (vanilla patterns, lined
      up where they agree best; the beats that differ and the throws that
      fly and were not seen are listed). Still open: knowing the pattern
      also tells the tracker how many balls there are, so the least likely
      of too many candidates can be discarded rather than counted (owner,
      2026-11-15).
- [ ] When the reading is not clear, show what it most likely is with
      some measure of confidence, or the other patterns that would fit as
      well (77722 against an uneven 5 ball cascade).
- [x] A 2 by the clock: a ball held has a longer dwell than one thrown
      on. Done from the flight before it (2026-11-22): its time in the air
      and the usual dwell say its value, and the beats left to the ball's
      next throw were in the hands, 2s or a 1 (README finding 16). Only
      where the hands show the skipped beats; the owner does not expect
      77722 to come out right, and it does not (its flights alternate
      hands).
- [x] Ball count on the 70706 clip is 5, not 4: a piece of a fall that no
      flight took up counts as a ball of its own. The count is now of the
      balls in play at once (2026-11-22): 4 of 4, and right on 10 clips of
      24.

- [x] Hand and beat logic against the benchmark, first round: flights
      start at the hand (the ball was first seen 20 to 80 cm above it in
      every clip but 70706, so throws were late and belonged to no hand),
      pieces on one parabola are one flight, one hand does not throw
      twice in a tenth of a second, and the beat is a median over short
      stretches. Fountains from under 5% to 55 to 72% in pattern.
- [ ] Holds and handoffs by the clock: 77722 reads 5 5 5, because the
      juggler shortens the 2s. Reading it as 77722 needs to know the
      pattern (the siteswap input) or to infer it; the benchmark's "as
      read" column assumes the 2s take their full beats, which nobody
      juggles. Still 5 5 5 after the 1s and 2s were read from the flight
      before them (2026-11-22): its flights go right, left, right, left,
      so the hands do not show that two beats were skipped.
- [ ] Values two too high on a sixth of a fountain's throws (8 for 6):
      one ball too many in a hand's queue shifts every throw of that
      hand by one for seconds. It starts at a catch that got no hand
      because the flight was lost above it. Tried: following such a
      flight on to the hand. Fountains gained (to 69 and 78%), but the
      ball count came out right on 4 clips instead of 8, so it is not
      in. In since 2026-11-22, with the balls counted in play at once,
      which takes care of the count: without it catches found fall from
      83% to 77% and the base patterns from 70% to 58% in pattern.
- [x] The beat from each hand's own rhythm (the shorter gaps between one
      hand's throws are two beats), with throws that got no hand left out
      of the fit. 7 balls to 59 and 67%.
- [x] 6_20261022 reads 9 balls and values around 10 where its three
      sister clips read 6: look at what differs. 7 balls and 63% 6s on
      2026-11-22, after the pieces of a flight were joined and the
      flights lost at their top were no longer counted as caught.
- [ ] The low resolution 30 frames a second clips read the beat two or
      three times too fast since 2026-11-16 (5713 10.7 beats a second,
      70701 13.5, 6815 8.6): find out why.
- [ ] 2s read where there are none, at a throw that was not seen: seven
      in 645, one in 70706 (100% to 88% in pattern). A ball thrown and
      not seen, its catch not seen either, looks like a ball held.
      Perhaps: a hold is believed where it repeats with the pattern's
      period, or the siteswap input says the pattern has 2s.
- [ ] On an empty beat (70706, 50505) a held ball and an empty hand look
      the same. The number of balls would tell them apart.
- [ ] The 30 frames a second, low resolution clips (52440, 53502, 5713,
      70701) find a handful of throws: a detection problem.

- [x] A ball's time in the hand is costed against the clip's usual dwell,
      not in seconds: a hand with one ball too many in its queue no
      longer throws every ball a round late. Flights-only patterns from
      39% to 45% in pattern, 70706 back to 100%, one fountain to 86%.
- [ ] The measure that matters (owner, 2026-11-15): that every throw is
      found and none is found where there is none, more than the value
      each gets. The balls are followed well; the values are hard, and
      the juggling itself is not exact. The benchmark has a column for
      throws found against throws counted; only the 9 ball clip has a
      count (91 of 103). Count the others.
- [ ] False throws after the juggling has stopped, and below the juggler
      (the fountain of 2026-10-22). Fewer since 2026-11-16: 284 catches
      found that were not marked, from 708, mostly by no longer counting
      a flight lost at its top as caught (without that rule: 696). Tried: dropping every flight whose
      top stays below both hands. It took real throws with it on the low
      resolution clips (52440 from 21 throws to 12) and is not in. Find
      the run first: where sustained juggling starts and ends.
- [ ] The values of a whole clip still move when a few flights are added
      or dropped (the 7 ball YouTube clip went from 54% to 17% in one
      trial): the ball identities hang on little.

- [x] A tool to mark a clip's catches by hand, in the page: a switch
      under the video, C at each catch or a click on the ball (which
      keeps where it was), Z to take one back, slow playback. The
      benchmark scores the tracker's catches against the marks: found,
      extra between the first and last, and outside them.
      `http://localhost:8092/__clips` has a link per clip.
- [x] The marks laid out along the clip as a rhythm (owner: hard to see
      a mistake otherwise): a tick per catch, one too near the one before
      and a gap too long flagged, a click goes there and the mark can be
      taken out.
- [ ] First scores against catches marked by hand, 2026-11-15, six
      clips, 451 catches: 312 found (69%), 159 found that were not
      marked. 645: 114 of 120, 24 extra. 6662: 77 of 89, 53 extra.
      66661: 60 of 96, 9 extra. 5713: 32 of 50, 20 extra. 52440: 25 of
      45, 44 extra. 53502: 4 of 51. To look into: whether the marks
      include the 1s and 2s, which the tracker cannot see (66661 has one
      in five); how many "extra" are real catches timed more than 0.15 s
      off, which count as a miss and an extra both; the many extra on
      6662 and 52440.
- [x] Mark the catches of the benchmark's clips (the owner, a few to
      start with), then judge changes by catches found and false ones.
      All 24 clips have marks, 2001 catches.

- [ ] The owner's focus (2026-11-15): get the base patterns, cascade
      and fountain, very precise before the harder ones. The benchmark
      has a line for them (8 clips: four of 6 balls, three of 7, one of
      9). 2026-11-22: 71% in pattern, the ball count right on 4 of them;
      their catches are marked now, and found on nearly all (the 7 ball
      YouTube clip 142 of 147, the 9 ball one 87 of 100). The marks count a handoff (a 1) as a catch,
      and not a hold (a 2).
- [x] The fountain of 2026-10-22 reads 4% in pattern where its sister
      clips read 63 to 86%. 63% on 2026-11-22 (sisters 79 to 92%). Half its flights are pieces under 0.6 s (69
      of 136, against 19 of 87 in a good clip): balls lost in mid air,
      and bounces on the floor. Tried, without gain: giving pieces of
      one flight more room to agree across a longer gap (some clips up,
      others down, the 7 ball YouTube clip from 54% to 15%), and taking
      the beat's first guess from the middle per-hand gap instead of a
      short one (no change at all: the fit that follows ends in the same
      place). `test/bench-flights.test.ts` writes out a clip's flights
      to look at.

## Analysis UI

- [x] Ladder diagram: reuse the existing Ladder Diagram component for the
      idealised view (each throw carries its beat now), or generalise it.
- [x] Peaks: show the different throw heights, each flight's top marked
      and coloured by its value.
- [x] Toggleable overlays on the video: flight paths, peaks, hands, throw
      values.
- [x] Advanced overlay options, next to the toggles: the radius of the
      ball highlight, how the trace behind a ball is drawn.
- [x] Jump from an event back to the video: clicking a throw (an atypical
      one above all) seeks to its frame and highlights it and how it
      differs.
- [x] Heatmap of all orbits combined.
- [x] Rhythm: play the detected rhythm back with the metronome library,
      to make the unevenness audible.
- [x] Quality setting as a slider or toggle from faster to slower, with
      the trade in precision said next to it, in place of the width in
      pixels. Find a sensible default.
- [ ] Example videos for a first visit: three small ones with thumbnails
      at the top, downloaded and cached on a click. Before any analysis
      the video area shows a still of a finished one with its overlays
      (the middle of the 70706 clip, say).
- [x] Cite the paper at the bottom of the page with the existing reference
      helper (as the Juggling Cards app does for Multiplex).
- [x] Watermark on the processed video: the Go Juggle logo and juggle.ch.

- [ ] Left over from the items ticked above (2026-11-15): the peaks
      layer marks the top of a flight while the ball is in the air, with
      its value, and does not yet compare heights; the toggles do not
      cover throw values on their own; jumping to a throw does not yet
      show how it differs from the usual; the quality setting's default
      (Balanced, 540 wide) is not measured against the others; the
      watermark is on the page only, there being no processed video to
      save yet.

## Long videos

Use case: upload a long training session (15 minutes of 6 ball practice
with many attempts, say), let the analysis run in the background, and be
notified when it is done.

- [ ] Split a long video into runs and analyse each on its own.
- [ ] Run the analysis in the background and notify when it is done.
- [ ] List the runs, searchable and sortable: find the longest, jump to it
      in the video.
- [ ] Compare runs: consistency, how attempts differed.
- [ ] Download a single run as its own clip.

## Speed and browsers

- [ ] Phone (Galaxy S24, Chrome): a 17 s clip took about a minute before
      the hands were found half as often and the picture was cropped.
      Measure again; the page shows where the time goes.
- [x] Find the hands less often: ten times a second, filled in between.
- [x] Tried and removed: a switch to analyse without the hands. On the
      70706 clip that took a third less time and read 7 balls and values
      of 3 to 6: the hands are what keeps the balls apart and counts the
      empty beats, so there is nothing to choose.
- [x] Run the hand model in a worker beside the reading, so that the two
      overlap instead of adding up. On the desktop the frames then wait
      0.7 s for the hands rather than 5.6 s, though reading the pixels
      back takes 2 s longer beside it (17.3 s to 14.6 s in all). Only in
      the built app: under Vite's dev server the worker does not start
      and the model runs on the page's thread as before.
- [x] Hand model on the processor when it runs in the worker. On the
      graphics card it holds up reading the frames back, which waits for
      the same chip. The phone, a 27 s clip: 31.5 s with the model on the
      page's thread, 21.9 s in the worker on the graphics card, 12.0 s in
      the worker on the processor. The desktop: 14.6 s against 14.1 s.
      `?hands=gpu` on the page still tries the graphics card.
- [ ] Not worth doing: finding the hands only around throws and catches.
      With five throws and five catches a second that is every tenth of a
      second anyway.
- [ ] Skipping frames (`?step=2` on the page): tried on the 70706 clip,
      60 frames a second. Every other frame saves a third of the time and
      none of the decoding, which goes through every frame regardless;
      some values slip (an 8 or a 6 for a 7), heights scatter, a few
      hands are wrong. Every third frame breaks it (3 balls, values of 1
      to 10). Not a default; perhaps the fastest notch of a quality
      setting for 60 frames a second clips.
- [ ] Firefox for Android gives a blank picture of any video drawn to a
      canvas (Mozilla bug 1526207). Nothing to do in the app but say so,
      short of decoding in software.
- [ ] Reading pixels back has a floor that cropping does not remove
      (about 4 ms a frame on the desktop). Drawing only the region on the
      frames the pose model does not need may lower it.

## Test data

- [ ] Do not tune on the 70706 clip alone: it is an unusual pattern, and
      what is fitted to it may not hold elsewhere. Every change to the
      tracker is checked on several clips of different patterns.

- [ ] First look beyond the 70706 clip, 2026-11-15, at the default width
      of 540 with the hands. All three are 30 frames a second, 1080 by
      1920, the juggler small in the picture (90 to 120 pixels to the
      metre at 540 wide, against 167 in the 70706 clip), balls against
      the sky:

      | Clip | Expected | Got |
      |---|---|---|
      | 7 balls | 7 balls, all 7s | 5 balls, values 3 to 10, every throw given to the left hand |
      | 978 | 8 balls, 9 7 8 | 9 balls, values mostly 13 to 19, nearly every throw the left hand, 13.3 beats a second |
      | 6b 855 | 6 balls, 8 5 5 | 3 balls, 69 throws in 30 s, values 1 to 15 |

      What it shows: with the juggler this small the hands are a few
      pixels apart and nearly every throw goes to one hand. The empty
      beat rule then takes every gap for an even number of beats, halves
      the beat and doubles the values (978 reads about twice 9 7 8). So
      the rule made for 70706 does harm where the hands cannot be told
      apart; it needs to know when to trust them. The 7 ball and 855
      clips also lose most of their flights: balls about 3 pixels wide.
- [x] A benchmark that runs every labelled clip and prints balls, values
      and beat against what is expected (`pnpm run bench` in
      video-tracker-core; its README has the baseline). Five clips so far.
- [x] More labelled clips from other setups: the owner named the
      pattern of 21 of their own clips (renamed `<siteswap>_<date>.mp4`
      in `~/Videos/Juggling`). 26 in the benchmark now; the README of
      video-tracker-core has the baseline. Only 70706 reads right.
- [ ] The benchmark takes seven minutes, nearly all of it the 7522 clip
      (14 balls counted, 38 beats a second): find what makes the tracker
      so slow on it.
- [x] The dumps that seemed to have no hands had them: the pose model
      found hands in every clip. No throw was near enough to one, because
      flights started where the ball was first seen.
- [ ] 9 ball clip: the dump has no hands at all; find out whether the
      pose model saw nobody.
- [ ] Six clips from YouTube are in `~/Videos/Juggling/youtube` (9 balls,
      978, 6b 855, 7 balls, a 4 ball shower, sync (8,6x)*), none run
      through the tracker yet. The titles say what the pattern is.
- [ ] juggling-records.com lists tricks with video links: a source for
      more clips with a known pattern.

## Other methods

- [x] Subtracting frames for a fixed camera so that only what moves is
      left: this is what the detector does (a median background, then
      the pixels that differ from it).

## Real paths for the animator

- [ ] Asked 2026-11-26, while the animator's Mills mess got its arms
      going one over the other (branch feat/378-articulated-juggler):
      measure how real juggling moves, to model the animator's curves on
      it instead of guessing. The animator's presets come from Juggling
      Lab's hand tables, which put every hand at one height and depth;
      where the arms cross, the animator now moves the top hand up and
      forward and the other down and back, which splits a Mills mess's
      orbits into higher and lower ones. How much a juggler really does
      that, and how much of it is depth rather than height, is unknown.
- [ ] Export each ball's position frame by frame, not only the throws
      and catches. Fit a parabola to every flight for exact release and
      catch points and times; the stretches between flights are the
      hands' carries, the paths the animator's choreographies describe
      (a catch, a throw and the points between, per slot).
- [ ] Film at 120 or 240 frames a second, and from a second phone at the
      side for depth (which arm crosses in front, how far forward).
- [ ] Fit the tracked carries to the animator's choreography format, so
      a preset can come from the owner's own juggling, and the animator
      can be checked against the real thing.
- [ ] Balls with a motion sensor inside (accelerometer and gyroscope):
      near zero acceleration in flight gives the throw and catch moments
      exactly, and the gyroscope the spin; positions drift within a
      fraction of a second, so they would add timing and spin to the
      video's positions rather than replace them.
