# Video Tracker: ideas ledger

What the owner asked for or suggested for the Video Tracker and has not
been built yet, so that nothing is lost between sessions. Collected on
2026-11-15. Tick an item when it lands; add new ones at the end of their
section. What the tracker cannot do yet for technical reasons is in
`packages/video-tracker-core/README.md` under Known gaps.

## Video tools

- [x] Crop in space automatically: look only at the part of the picture
      where something moves (`movingRegion`).
- [ ] Crop in space by hand, with the automatic region as the suggestion.
- [ ] Crop in time: cut off what comes before the juggling starts and
      after it ends.

## Throw detection

- [ ] 6 ball async shower: hand crossing throws were reported that never
      happened, and values from 4 to 9 for throws that were consistent in
      height and timing. A shower has 1s, which are not flights and are
      not detected.
- [ ] Siteswap inference: many of the value combinations the tracker
      reports cannot be a siteswap, yet the juggling goes on, which is a
      contradiction. Fit the nearest valid pattern and flag what
      contradicts it.
- [ ] Siteswap input: let the user say what the pattern is, and compare
      the clip against it.
- [ ] Ball count on the 70706 clip is 5, not 4: a piece of a fall that no
      flight took up counts as a ball of its own.

## Analysis UI

- [ ] Ladder diagram: reuse the existing Ladder Diagram component for the
      idealised view (each throw carries its beat now), or generalise it.
- [ ] Peaks: show the different throw heights, each flight's top marked
      and coloured by its value.
- [ ] Toggleable overlays on the video: flight paths, peaks, hands, throw
      values.
- [ ] Advanced overlay options, next to the toggles: the radius of the
      ball highlight, how the trace behind a ball is drawn.
- [ ] Jump from an event back to the video: clicking a throw (an atypical
      one above all) seeks to its frame and highlights it and how it
      differs.
- [ ] Heatmap of all orbits combined.
- [ ] Rhythm: play the detected rhythm back with the metronome library,
      to make the unevenness audible.
- [ ] Quality setting as a slider or toggle from faster to slower, with
      the trade in precision said next to it, in place of the width in
      pixels. Find a sensible default.
- [ ] Example videos for a first visit: three small ones with thumbnails
      at the top, downloaded and cached on a click. Before any analysis
      the video area shows a still of a finished one with its overlays
      (the middle of the 70706 clip, say).
- [ ] Cite the paper at the bottom of the page with the existing reference
      helper (as the Juggling Cards app does for Multiplex).
- [ ] Watermark on the processed video: the Go Juggle logo and juggle.ch.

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
- [x] A switch to analyse without the hands. On the 70706 clip that
      takes a third less time and reads 7 balls and values of 3 to 6: the
      hands are what keeps the balls apart and counts the empty beats.
- [x] Run the hand model in a worker beside the reading, so that the two
      overlap instead of adding up. On the desktop the frames then wait
      0.7 s for the hands rather than 5.6 s, though reading the pixels
      back takes 2 s longer beside it (17.3 s to 14.6 s in all). Only in
      the built app: under Vite's dev server the worker does not start
      and the model runs on the page's thread as before.
- [ ] Hand model on the processor or the graphics card (`?hands=cpu` on
      the page tries the processor). In the worker on the graphics card it
      holds up reading the frames back, which waits for the same chip: on
      the phone reading a 27 s clip went from 1.5 s to 11.7 s (21.9 s in
      all, from 31.5 s). On the desktop the processor gives the reading
      its time back (5.9 s to 3.8 s) and the frames wait 2.8 s for the
      hands instead of 0.7 s: 14.1 s against 14.6 s. Measure on the
      phone and make the faster one the default.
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

- [ ] Six clips from YouTube are in `~/Videos/Juggling/youtube` (9 balls,
      978, 6b 855, 7 balls, a 4 ball shower, sync (8,6x)*), none run
      through the tracker yet. The titles say what the pattern is.
- [ ] juggling-records.com lists tricks with video links: a source for
      more clips with a known pattern.

## Other methods

- [x] Subtracting frames for a fixed camera so that only what moves is
      left: this is what the detector does (a median background, then
      the pixels that differ from it).
