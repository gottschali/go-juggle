# @gojuggle/video-tracker-core

Tracks juggling balls through a video and reads flights, throws and catches
off the tracks. This file summarises the paper the tracker follows, what we
kept, what we changed and why, and what the first experiments showed.

## The paper

J. M. Cozens and S. J. Godsill, "Bimodal Multi-Object Localisation, Siteswap
Inference, and Analysis for Competitive Juggling", FUSION 2024
(`references/papers/`). The code was announced but never released.

The idea: a juggled ball has two kinds of motion. In the air it is in free
fall and highly predictable; in the hand it is pushed around and not
predictable at all. One filter cannot be tuned for both, so each ball gets
two, and the tracker keeps a running probability of which one applies.

The pipeline, in the paper's order:

1. **Segmentation.** Colour filtering plus Mixture of Gaussians background
   subtraction gives ball centres per frame. Assumes a fixed, upright camera,
   the juggler parallel to the image plane, and balls that contrast with the
   background.
2. **State.** Per ball `[x, y, vx, vy, ax, ay, a]` in pixels: position,
   velocity, acceleration, and `a`, gravity as the camera sees it. Tracking
   `a` per ball absorbs changes in depth (a ball nearer the camera falls
   faster in pixels) and later gives the pixel to metre scale.
3. **Two modes.** Airborne: constant velocity across, gravity `a` down, small
   white acceleration noise. In hand: constant acceleration with white jerk
   noise, so anything goes.
4. **IMM filter.** An Interacting Multiple Model Kalman filter per ball
   mixes the two modes each frame by a switching matrix
   (`[[0.98, 0.05], [0.02, 0.95]]`, per frame) and weighs them by how well
   each predicted the detection.
5. **Gravity observation.** `a` is observed indirectly: a kernel density
   estimate over the ball's recent vertical accelerations, times a Gaussian
   prior, and the peak is fed to the filter as a measurement. It is trusted
   much more in the airborne mode.
6. **Initialisation.** The number of balls is the most common number of
   detections per frame over the clip; all balls start in the first frame.
7. **Association.** Global nearest neighbour: a likelihood matrix of
   detections against balls, solved with the Hungarian algorithm.
8. **Throws.** After the fact: threshold the in-hand probability at 0.8,
   clean it up morphologically, and take the hand to air transitions. Live:
   a 7x7 logistic convolution over the state history, trained on hand
   labelled throws.
9. **Siteswap.** A ball by beat matrix; a throw's value is the number of
   beats until the same ball is thrown again. A separate "Metrogram" beat
   tracker supplies the tempo and fills in throws that were not seen (0, 1
   and 2).
10. **Analytics.** Dwell ratio, tempo, depth from `a`, minimum distance
    between balls.

What the paper leaves out: every noise parameter, the gravity prior, the
window lengths, the trained weights, any dataset and any accuracy figure
("for all the presented examples, the correct Siteswaps were inferred").
Left and right hands are not described. Async siteswaps and balls only. So
this package is a reimplementation guided by the paper, with its own tuning.

## What this package does

```
detections per frame ─► BallTracker (causal: IMM per ball + association)
                              │ tracks
                              ▼
                        analyze() (after the fact)
                              │ measures gravity and noise, tracks again
                              ▼
                        fitFlights(): a parabola per flight
                              │
                              ▼
            flights, throws, catches, hands, beat, throw values
```

- `BallTracker.step(frame)` is causal and frame by frame, so a live feed can
  use it as it is.
- `analyze(frames)` is the precise path for a recorded clip. Nothing knows
  the camera's gravity up front, and every scale in the tracker hangs on it,
  so the clip is tracked with a guess, gravity and the detector's noise are
  measured from the flights that came out, and the clip is tracked again.
- All metric settings (noise in metres, hand reach) are converted to pixels
  through `gravityPx / 9.81`.

### Kept from the paper

The state vector, both motion models and their noise matrices, the IMM
mixing and update, the gravity state with its kernel density observation,
Hungarian association, and the rule for a throw's value.

### Changed, and why

| Paper | Here | Why |
| --- | --- | --- |
| Switching matrix per frame | Mean sojourn times in seconds | The same behaviour at 30, 60 or 120 fps and with uneven frame times. |
| Modes weighed by position and gravity observation | Position only | The gravity observation's noise differs per mode by design, which favours the airborne mode whatever the ball does. |
| Gravity samples from the filtered height | From a parabola through raw detections | Keeps the filter's own gravity estimate from feeding back into its observation. |
| Fixed ball count, all present in frame one | Tracks are born from unclaimed detections and confirmed after a few sightings | Clips start mid pattern and balls get dropped. `maxBalls` still caps it. |
| A hidden ball is extrapolated | After 0.1 s unseen it is parked where it vanished, with the hand's reach as uncertainty | A ball in the hand is hidden most of the time; extrapolating the airborne mode sends it to the floor. |
| Throws from the in-hand probability | From where the path leaves a fitted parabola | See the first finding below. |
| Throw value by counting beats in a matrix | By time to the ball's next throw over a fitted beat | A throw that went unseen does not shift every value after it. |
| Trained 7x7 throw detector for live use | Not built | No labelled data. The synthetic clips could train one later. |
| Metrogram beat tracking | A least squares beat over the throw times, the hands saying which beats had no throw | Enough for steady patterns; tempo changes within a clip are not followed yet. |

### Beyond the paper

- **Flight fitting.** Each flight is a least squares parabola through its
  raw detections, with the flight's own gravity fitted when it has enough
  points. This is what gives sub-pixel apex heights, and it is the natural
  input for comparing a throw against the ideal one.
- **Sub-frame throw and catch times.** Once a ball leaves its parabola the
  distance from it grows with the square of time, so two detections off the
  parabola locate the moment to better than a frame.
- **Hands.** Throw and catch positions are split into a left and a right
  group across the picture.
- **Noise measurement.** The detector's jitter is read from the clip (the
  misfit of a parabola over every five consecutive detections) rather than
  configured.

## Findings so far

All from synthetic clips: the animator's simulation of a pattern seen
straight on at 60 fps, with 1.5 px noise, balls hidden 70% of the time in
the hand and 5% misses in the air (`test/synth.ts`). The first gravity
guess is 30% off on purpose.

1. **The in-hand probability is not a reliable throw detector on its own.**
   On a low, smooth 3 ball cascade the hand moves the ball with
   accelerations of the order of gravity, and the filter stayed "airborne"
   through most carries. Flights seeded from it came out three frames too
   long at each end, and neighbouring flights merged. The path still leaves
   the parabola clearly, so fitting decides and the IMM is left to do what
   it is good at: association and following the ball.
2. **The two pass analysis matters.** With the measurement noise set from
   the clip the tolerances tighten by a factor of three or more, and gravity
   converges to within 1% from a 30% wrong start.
3. **Accuracy**, mean absolute error against the simulation:

   | Case | Throws found | Values right | Apex | Throw time |
   | --- | --- | --- | --- | --- |
   | 3 balls, no occlusion | all | all | 0.17 px | 3 ms |
   | 3, 4, 5 balls | all | all | under 0.5 px | 15 to 25 ms |
   | 534 | all | 32 of 34 | 3 px | 16 ms |
   | 7 balls | all | 38 of 40 | 0.9 px | 16 ms |
   | 9 balls at 30 fps | all | all | 1.1 px | 13 ms |
   | 14 balls | all | 34 of 56 | 13 px | 11 ms |

   Throw times with occlusion are limited by when the ball is first seen
   again, not by the fit: without occlusion the error is 3 ms, a fifth of a
   frame.
4. **The beat needs care at low frame rates.** At 30 fps throw times are
   quantised to a third of a 9 ball beat. Estimating the beat from single
   gaps was 7% off, enough to get every value wrong; gaps over several
   throws, then a fit that counts beats from throw to throw, fixed it.
5. **Flights cut off by the clip's ends must be marked** (`throwSeen`,
   `catchSeen`): seven balls in the air at frame zero otherwise look like
   seven throws at once.

## Findings on real clips

From the first runs on phone clips (1080x1920 at 60 fps, analysed at 540
wide, where a ball is 5 to 10 pixels across), through `test/clip.test.ts`
and the Video Tracker page:

1. **A median background is enough to find the balls.** With a fixed
   camera, the per pixel median over 15 to 25 frames spread across the clip
   has no balls in it, and "differs from it, ball sized, roughly round"
   finds them without knowing their colour. Fitted parabolas sit on the
   detections to 0.2 to 0.4 px RMS.
2. **The balls' colour can be read from the flights**, so no tap is needed
   to calibrate: track everything that moves, take the median colour along
   the flights (a flight is a ball beyond doubt), then drop the candidates
   of other colours and track again. Picking the most common blob colour
   instead was unstable: it chose the juggler's shirt on one stretch of a
   clip and the balls on another.
3. **Flights break in the air on real footage.** A white ball passing a
   skylight, or two balls crossing, hides or distorts the blob for a few
   frames; the track is lost, or swaps to the other ball, and a new one
   starts mid flight. Tolerances therefore scale with the ball's radius,
   not only the measured jitter, and a flight is followed through all the
   detections of each frame rather than through one track: whatever lies
   on its parabola belongs to it. Extrapolating one piece's fit to find
   the next does not work without some slack: half a flight says too
   little about gravity.
4. **What moves near the body is the main source of junk**: hands,
   sleeves, and background of the balls' colour that a moving leg uncovers
   (red balls in front of a red fence). Tracks that never fly are dropped,
   and flights must cover some height, but candidates near the hands still
   cost flights and identities.
5. **Reading frames from a playing video skips some.** In the browser,
   `requestVideoFrameCallback` at half speed delivered 234 of 360 frames of
   a 60 fps clip in a first try. The tracker tolerates the gaps, but found
   fewer throws than from every frame. Decoding with WebCodecs would give
   every frame with its timestamp.

6. **The colour must be applied per pixel, not per blob.** A ball below
   shoulder height moves together with the arm behind it, and the two are
   one moving blob, too large to be a ball. Keeping only pixels of the
   balls' colour separates them. On the test clip (4 red balls) that took
   the usual number of candidates per frame from 3 to 4, the right count.
   So the moving pixels of every frame are kept (`movingPixels`) and
   grouped a second time once the colour is known (`findBlobs`).
7. **Colours must be compared by chromaticity.** In plain RGB distance,
   skin is as near to a red ball as the ball's own shaded side, and hands
   and face became ball candidates. Comparing each channel's share of the
   brightness, with brightness itself only loosely bounded, removed them.
   Tightening the tolerance further only lost real detections.
8. **Long flights are not parabolas in the picture.** With the phone on
   the ground looking up, a 1.2 s flight drifted smoothly up to 12 px off
   its best parabola while every single detection was fine. The top of
   the arc is further from the camera than the bottom, so gravity seems
   weaker up there; drag adds a little. The paper assumes a level camera.
   Flights longer than 0.6 s are now fitted with a cubic term, which
   follows them to about a pixel. Rectifying the camera's tilt once for
   the whole clip, from the flights, would be the cleaner fix and would
   also make heights in metres right.
9. **In front of the face and hands, the blob's centre is unreliable.**
   For the last 0.2 s before a catch the ball overlaps skin and sleeve,
   and its centre was pulled up to 13 px off the path. That stretch came
   out as a separate short "flight"; such pieces are now given back to
   the flight they continue (`absorbFragments`). Throw and catch times
   are therefore much less certain than the path in the air. Knowing
   where the hands are, from pose estimation, is the likely remedy.

10. **Pose estimation settles the hands.** With MediaPipe's pose model
    giving the palms and the face (`hands.ts`; the browser side is in
    video-tracker-react), each throw and catch goes to the nearer hand,
    and a hand throws the ball it caught, the one held longest first.
    On synthetic clips this alone makes 534, 7 balls and a 14 ball flash
    come out entirely right (ball count and every throw value), where
    tracks alone got 60% of the 14 ball values. The face is masked out
    of the candidates.
11. **A piece that only falls is not a throw.** Nobody throws a ball
    downwards: such a piece is the end of the flight that stopped just
    before it, or a ball first seen in mid air.
12. **Hands close together make catches ambiguous.** In the test clip the
    palms are 30 cm apart in the picture, and a catch near the middle was
    given to the wrong hand a few times, which strands the ball there.
    A hand with nothing to throw now takes back the ball whose catch was
    the closest call.
13. **A playing video cannot be read with the pose model in the loop.**
    One frame in fourteen was caught. Stepping through the clip by
    seeking gets every frame, at about 130 ms a frame: 60 ms seeking,
    45 ms reading the pixels and finding what moves, 20 ms for the pose
    on every other frame, the rest tracking. A 13.6 s clip takes two
    minutes. Where the browser can decode the file with WebCodecs the
    frames come at about 1.5 ms each instead; what is left is the pose,
    30 ms on every other frame, and reading the pixels back, 6.5 ms.

A check against a known pattern, 70706 with 4 balls, 13.6 s, with the
pose: the throws come out as three from the right hand, three from the
left, over and over, the third of each lower, which is the pattern. The
four balls follow each other in order through the whole clip: every
throw is the ball thrown four throws before. That took matching throws
to catches over the whole clip at once (`ballsByHand`); taking them one
at a time, each slip started a new ball, and 9 were counted. 5 still
are: a piece of a fall that no flight took up counts as a ball of its
own.

14. **Not every beat has a throw.** 70706 throws on three beats in five,
    and a beat taken from the gaps between throws came out at 0.50 s
    where it is 0.21 s, so the values read 3 3 2. The hands take turns
    by the beat, so they say what was skipped: two throws from one hand
    are an even number of beats apart, two from different hands an odd
    number, and a ball back in the hand that threw it has an even value.
    Each gap is rounded to the nearest count the hands allow, which also
    forgives a throw timed half a beat off (the 7 after the 6 comes
    0.05 to 0.2 s after it in the clip, not 0.21). With that every
    valued throw of the clip reads 7 7 6, 31 of 31.

## Benchmark

`pnpm run bench` runs the tracker over real clips whose pattern is known
and prints, for each, the balls counted against the balls there are, how
many throws got a value, the share of those that lie in a run of the
pattern's own throws, the values read most often, the beat and the share
of throws given to the right hand. A change to the tracker is judged on
all of them, not on the clip it was made for.

It reads dumps, not videos: what the browser gave the tracker for a clip,
the ball candidates and the hands. The pose model only runs in a browser,
so each clip goes through one once (`bench/collect.mjs` says how); after
that the benchmark takes seconds and needs no browser. The dumps are not
in the repository (`~/Videos/Juggling/bench` by default); the clips and
what is expected of them are in `bench/clips.json`. A change to how the
balls are detected or how often the hands are found needs the dumps made
again.

The pattern column gives the siteswap and, in brackets, what it should
read as: a 2 is a ball held and a 1 a ball handed across, neither is a
flight the tracker sees, so the flight before runs on to that ball's next
one (in 7742 the 4 reads 6).

Where it stands, 2026-11-15, 24 clips (two more are listed and left out:
a meadow moving in the foreground):

```
balls right on 8 of 24 clips; in pattern on average 26%, 45% over the 11 patterns that are all flights
clip                      pattern (as read)   balls     throws     valued  in pattern  most read                  beats/s  right hand
52440_20260426_173321     52440 (4 5 6)       5 of 3    21         16      0%          2:31% 9:13% 3:13% 1:13%    2.5
53502_20260426_213655     53502 (5)           4 of 3    1          0       0%
5713_20260427_170128_1    5713 (7 4 5)        4 of 4    16         12      0%          4:33% 10:17% 3:17% 2:17%   2.8
645_20260927_125832_1     645 (6 4 5)         6 of 5    117        111     59%         5:28% 6:27% 4:26% 7:6%     4.0      52%
6662_20261014_203646_1    6662 (8 6 6)        5 of 5    57         52      6%          6:13% 3:12% 5:10% 8:10%    4.2      62%
66661_20260414_175501_1   66661 (6 7 6 6)     5 of 5    62         57      0%          8:33% 6:19% 5:9% 9:9%      4.4      48%
6815_20260823_172147_1    6815 (8 5 7)        6 of 5    23         17      0%          7:35% 4:18% 5:12% 9:12%    4.9      55%
6_20261019_173138         6 (6)               7 of 6    85         78      63%         6:63% 8:9% 7:6% 4:5%       4.4      49%
6_20261022_171425_1       6 (6)               10 of 6   90         81      4%          10:32% 9:14% 8:11% 7:6%    6.3      52%
6_20261024_143518_1       6 (6)               8 of 6    84         77      86%         6:86% 7:4% 5:3% 25:3%      4.1      50%
6_20261024_144552_1       6 (6)               9 of 6    71         64      78%         6:78% 5:5% 8:5% 7:5%       4.2      51%
70701_20260428_185857     70701 (7 8)         9 of 3    28         21      0%          7:19% 6:14% 2:10% 5:10%    3.8      43%
70706                     70706 (6 7 7)       5 of 4    35         30      100%        7:67% 6:33%                5.0      51%
747525_20261007_204412_1  747525 (7 4 7 5 7)  6 of 5    46         40      0%          10:15% 5:15% 6:13% 12:10%  4.5      18%
771_20260923_202918       771 (7 8)           5 of 5    52         47      4%          6:28% 7:11% 8:11% 5:9%     4.9      55%
7742_20261014_205328_1    7742 (7 4 9)        7 of 5    55         48      6%          3:19% 4:19% 7:10% 6:8%     5.1      80%
777171_20261029_163554_1  777171 (7 7 8 8)    7 of 5    83         76      0%          9:21% 10:17% 7:13% 11:13%  5.3      65%
77722_20260925_213303     77722 (9 7 9)       5 of 5    147        142     0%          5:87% 4:9% 6:4%            3.1      51%
7_20261011_163629_1       7 (7)               7 of 7    19         12      75%         7:75% 4:8% 2:8% 8:8%       5.0      53%
7_20261029_165216_1       7 (7)               8 of 7    37         29      62%         7:62% 4:7% 6:7% 11:7%      4.9      46%
7b                        7 (7)               6 of 7    119        113     54%         7:54% 8:19% 6:12% 5:5%     4.9      52%
978                       978 (9 7 8)         9 of 8    178        169     2%          8:20% 7:14% 10:12% 9:11%   5.3      50%
855                       855 (8 5 5)         6 of 6    68         62      5%          5:15% 6:15% 7:11% 3:10%    4.6      59%
9b                        9 (9)               9 of 9    91 of 103  83      10%         10:19% 13:12% 9:10% 8:8%   7.1      61%
```

Patterns that are all flights mostly read as themselves now: three of the
four 6 ball fountains at 63 to 86%, the 7 ball clips at 54 to 75%, 645 at
59%, 70706 at 100%. That took starting each flight at the hand rather
than where the ball was first seen, joining pieces of one flight, a beat
taken from each hand's own rhythm, and costing a ball's time in the hand
against the usual dwell. The first run over these clips had 70706 at 100%
and nothing else above 24%.

The owner's measure is not the values but the throws: that every throw is
found, and none where there is none (after the juggling has stopped,
below the juggler). Only the 9 ball clip has a count so far, 103 by its
title, of which 91 are found. The other clips need counting.

What is still wrong: patterns with holds and handoffs (77722 reads 5 on
87% of its throws: the juggler does not wait out the 2s, and by the clock
the pattern is nearer a 5 ball cascade); the low resolution 30 frames a
second clips (52440, 53502, 5713, 70701), where few throws are found at
all; the fountain of 2026-10-22, with stray flights below the juggler; a
ball count one or two too high on half the clips. Small changes to which
flights are kept still move the values of whole clips, which says the
ball identities hang on little.

## Known gaps

- **Identity swaps.** Balls that share a hand, or cross closely, can swap
  tracks. This is the 14 ball result and the stray wrong values in 534 and
  7 balls. Likely fixes: first in, first out per hand, and checking
  identities against the inferred siteswap.
- **Throws of 1 and 2** are not flights and are not detected; they
  inflate the value of the throw before them. An empty beat (a 0) is
  counted only with the pose: without the hands the beat is the gap
  between throws, and 70706 reads 3 3 2. A pattern whose every gap
  skips beats the hands cannot show (600, or one hand alone) still
  comes out with too long a beat.
- **False detections** make extra tracks (14 tracks for 7 balls at one
  false detection every other frame).
- **Speed.** About 1 ms per frame for a whole analysis of 7 balls. In
  the browser the pose model and reading pixels back cost far more.
- **Without the pose** a track lost in the hand comes back as a new track
  and so a new ball: 6 are counted on the 70706 clip, and a synthetic
  cascade is miscounted in two clips out of five.
- **Scope.** One juggler, balls, async patterns, a fixed camera.
