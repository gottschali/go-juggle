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
| Metrogram beat tracking | One beat over the throw times, the hands saying which beats had no throw | Enough for steady patterns; tempo changes within a clip are not followed yet. |
| Unseen 0s, 1s and 2s filled in by the beat tracker | 1s and 2s from each flight's time in the air against the gap to its ball's next throw; 0s from the hands | The paper does not say how; this needs the hands at both ends of a flight. |
| Number of balls: the most common count of detections per frame | How many balls are in play at once, over most of the clip | Clips start mid pattern, balls are dropped and picked up again. |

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

15. **At 30 frames a second a single gap between throws is only known to
    a frame**, a third of a 9 ball beat. The beat is the average of the
    middle half of the gaps, each by the beats it spans: the frame makes
    as many gaps long as short, and cutting as many off each end keeps the
    average where it was, while a throw that is none, which spoils the two
    gaps beside it, falls among those cut. Keeping only the gaps within
    15% of the middle one, as first tried, threw out the long ones and not
    the short, and 9 balls at 30 fps read 55% of values right instead of
    all.
16. **The 1s and 2s show in the flight before them.** A 2 is a ball held
    through a beat of its hand and a 1 a ball handed across, neither a
    flight, so the flight before seems to run on to the ball's next throw:
    in 552 the 5 before a 2 reads 7. But that flight came down in time for
    a 5. Its time in the air plus the clip's usual dwell, rounded to the
    hands at its two ends, is its own value; the beats left over were in
    the hands, 2s if the ball was thrown again by the hand that caught it,
    a 1 among them if by the other. A beat they are put on must have no
    flight of its own, as one hand throws one ball a beat; where one is
    there, the value was read long for another reason (a ball given to the
    wrong hand) and is left alone. For a ball handed across to keep its
    identity, a catch by one hand taken up by the other a dwell and a beat
    later costs less than one by the wrong hand. And the usual dwell is the
    lower third of the shortest holds, not their middle: in 771, where
    every ball is handed across once a round, half of them include a 1.
    On synthetic clips 552, 6662, 7742, 5551 and 771 now read right, 1s
    and 2s included. 77722 cannot be read this way: its flights alternate
    hands, so the hands do not show the beats that were skipped.
17. **Count the balls in play, not the balls the flights make up.** A ball
    lost and found again, or a piece of a fall that no flight took up,
    becomes a ball of its own when the flights are put together, and
    adds one to the count for the rest of the clip. Counting how many are
    in play at once (from a ball's first throw to its last catch, the
    middle of that over the clip) leaves the first out, as it is in play
    when the ball it stands for is not, and the second counts for a
    moment.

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

The "in pattern" column compares what was read, 1s and 2s included, with
the siteswap itself; "as read" compares the flights alone with what they
should read as without the 1s and 2s, the measure before the tracker
could tell them; "1s 2s" counts the ones read. "catches found" is
against the catches marked by hand (`bench/collect.mjs`), "extra" those
found between the first and last mark that were not marked, "outside"
those found before or after.

Where it stands, 2026-11-22, 24 clips (two more are listed and left out:
a meadow moving in the foreground):

```
catches: 1653 of the 2001 marked by hand found (83%), 284 found that were not marked
cascades and fountains (8 clips): in pattern on average 71%, balls right on 4
balls right on 10 of 24 clips; in pattern on average 39%, 66% over the 11 patterns that are all flights; as read with the 1s and 2s left out 37%
with 1s or 2s (12 clips): in pattern on average 11%, as read 14%
clip                      pattern (as read)   balls     throws      valued  in pattern  as read  1s 2s  most read                   beats/s  right hand  catches found  extra  outside
52440_20260426_173321     52440 (4 5 6)       6 of 3    67          59      0%          5%       1 1    8:24% 4:12% 9:10% 6:7%      7.2      66%         31 of 45       40     0
53502_20260426_213655     53502 (5)           4 of 3    49          44      0%          43%      1 0    5:57% 7:9% 6:9% 12:5%       5.1      48%         37 of 51       14     0
5713_20260427_170128_1    5713 (7 4 5)        7 of 4    49          40      0%          0%              16:25% 14:13% 11:8% 29:5%   10.7     51%         35 of 50       17     1
645_20260927_125832_1     645 (6 4 5)         6 of 5    118         111     78%         69%      0 7    6:31% 5:30% 4:29% 13:3%     3.9      50%         117 of 120     8      0
6662_20261014_203646_1    6662 (8 6 6)        4 of 5    56          48      33%         17%      1 12   6:56% 5:8% 4:4% 17:4%       4.2      69%         72 of 89       9      0
66661_20260414_175501_1   66661 (6 7 6 6)     5 of 5    77          72      78%         54%      16 1   6:86% 5:10% 9:1% 8:1%       4.5      47%         76 of 96       3      1
6815_20260823_172147_1    6815 (8 5 7)        5 of 5    21          15      0%          0%       3 0    11:33% 12:20% 16:13% 10:7%  8.6      55%         20 of 24       2      2
6_20261019_173138         6 (6)               7 of 6    84          77      79%         58%      1 0    6:81% 7:5% 5:4% 12:3%       4.1      48%         81 of 81       9      4
6_20261022_171425_1       6 (6)               7 of 6    79          67      63%         46%             6:63% 7:9% 8:7% 1:4%        4.4      47%         66 of 67       17     4
6_20261024_143518_1       6 (6)               6 of 6    83          75      92%         91%      1 1    6:95% 5:5%                  4.2      51%         79 of 79       3      3
6_20261024_144552_1       6 (6)               6 of 6    69          62      89%         76%      1 0    6:90% 5:6% 7:3%             4.1      49%         67 of 68       2      4
70701_20260428_185857     70701 (7 8)         7 of 3    67          59      0%          0%       3 4    6:20% 8:10% 10:7% 17:7%     13.5     53%         26 of 29       39     5
70706                     70706 (6 7 7)       4 of 4    35          31      88%         100%     0 1    7:68% 6:29% 4:3%            5.0      51%         34 of 35       1      0
747525_20261007_204412_1  747525 (7 4 7 5 7)  5 of 5    50          44      0%          0%       2 2    7:23% 5:18% 10:11% 6:11%    4.4      23%         46 of 53       8      1
7522_20260709_155029_1    7522                excluded
771_20260923_202918       771 (7 8)           4 of 5    52          44      6%          16%      7 12   7:48% 9:14% 6:11% 11:5%     4.9      54%         59 of 110      4      1
7742_20260711_124906_2    7742                excluded
7742_20261014_205328_1    7742 (7 4 9)        3 of 5    42          35      0%          9%       1 4    4:31% 7:23% 14:9% 3:9%      4.9      81%         38 of 65       3      0
777171_20261029_163554_1  777171 (7 7 8 8)    6 of 5    73          67      16%         21%      17 7   7:45% 8:19% 9:13% 6:6%      5.0      65%         73 of 105      3      2
77722_20260925_213303     77722 (9 7 9)       5 of 5    148         141     0%          0%       1 0    5:87% 6:5% 7:4% 4:3%        3.4      51%         131 of 148     12     1
7_20261011_163629_1       7 (7)               6 of 7    16          8       56%         63%      0 1    7:63% 9:25% 2:13%           5.1      50%         15 of 15       0      1
7_20261029_165216_1       7 (7)               7 of 7    36          28      75%         39%             7:75% 9:11% 6:4% 4:4%       5.0      43%         31 of 31       5      4
7b                        7 (7)               7 of 7    149         139     87%         77%      1 0    7:88% 6:3% 8:2% 15:1%       4.8      49%         142 of 147     4      0
978                       978 (9 7 8)         8 of 8    186         172     22%         23%      4 4    7:28% 8:22% 9:17% 2:5%      5.3      50%         162 of 255     13     0
855                       855 (8 5 5)         7 of 6    136         128     55%         52%             5:49% 8:21% 6:10% 7:5%      4.6      47%         128 of 138     7      0
9b                        9 (9)               8 of 9    114 of 103  100     27%         21%             9:27% 7:13% 10:10% 11:8%    5.4      61%         87 of 100      18     9
```

Against 2026-11-15: of the catches marked by hand 83% are found (78%),
and 284 are found that were not marked (708). Cascades and fountains read
71% in pattern (54%), the patterns that are all flights 66% (45%). The
ball count is right on 10 clips (8). That came from following a ball lost
on its way down on to the hand it falls to, starting the scale from what
falls in the picture, joining the pieces of a flight broken in mid air,
dropping one of two flights that go side by side, not counting a flight
as caught where it was lost at its top, the beat from the middle half of
the gaps, and the balls counted in play.

Of the patterns with 1s and 2s, 66661 reads 78% in pattern and 6662 33%,
with 16 of the one's 1s and 12 of the other's 2s read; the others read
little of either. Some 2s are read where there are none, at a throw that
was not seen: seven in 645, one in 70706 (100% to 88%).

What is still wrong: 77722 reads as a 5 ball cascade, its flights
alternating hands; the low resolution 30 frames a second clips (52440,
53502, 5713, 70701, 6815), where the beat comes out two or three times too
fast; the ball identities, on which the values of whole clips still hang.

### The run finder

`pnpm run bench:runs` does the same for `findRuns`, on the videos whose runs
are labelled in `tools/audio-model/labels.json`. "clean" counts the labelled
runs that came out as one run of their own, "merged" those in one with the
run before, "split" the extra pieces and "false" the runs found where nobody
juggles. Labelled runs under 2 s do not count, found or not (`SHORT=3` for
another length). The errors at the start and end are in seconds, the middle
one and how large nine of ten stay.

Where it stands, 2026-12-26:

```
                   runs  found  clean  missed  merged  split  false  start: middle (90%)  end: middle (90%)
one run each       34    33     31     2       0       1      0      -0.15 (1.65)         +0.33 (1.67)
by movement        32    33     32     0       0       0      1      -0.59 (0.82)         +0.68 (0.75)
by hand, indoors   227   220    213    11      1       1      4      +0.12 (0.25)         -0.17 (0.32)
by hand, outdoors  54    47     43     2       6       0      1      +0.11 (0.50)         -0.09 (0.68)
```

The rule was tuned on the clips of one run each and on 20260201_131543,
20260414_175501_1, 20261221_173153 and 20261221_173848, and then checked on
the others. The two clips missed are of a pattern whose balls never rise
above the head, which this cannot see.

Two ways to see those from the same movement were tried on the hand-labelled
videos and do not work. A line low enough for the two clips (one face radius
above the nose, or two under it beside the head) also takes about 70% of the
moments between runs for juggling, against 15% now. And the movement in the
two clips is no more rhythmic than what happens between runs. It would take
the balls themselves, seen on the path of a throw.

## Known gaps

- **Identity swaps.** Balls that share a hand, or cross closely, can swap
  tracks. This is the 14 ball result and the stray wrong values in 534 and
  7 balls. Likely fixes: first in, first out per hand, and checking
  identities against the inferred siteswap.
- **Throws of 1 and 2** are not flights. They are read from the flight
  before them and the beat (finding 16), with the pose only, and only
  where the hands show the beats that were skipped. A throw that was not
  seen at all looks the same as a 2 on a beat with no other throw, which
  is how 645 and 70706 get 2s they do not have. On an empty beat a held
  ball and an empty hand cannot be told apart. An empty beat (a 0) is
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
