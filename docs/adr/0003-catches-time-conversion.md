# ADR 0003: Catches and time as one metric

- Status: proposed
- Date: 2026-10-17
- Issues: #203 (time and catches as one metric), #123 (juggling-records.com import)

## Context

A practice log measures one of two things: `catches` or `duration`
(`metric`, migration 5). Everything downstream reads one or the other, and
never both:

- a trick's record section shows two cards side by side with no way to compare
  them,
- a goal in catches is blind to a run entered as a duration,
- a bar reads one metric, so a log in the other does not count towards it.

For most patterns the two measure the same thing. A juggler who holds 5 balls
for two minutes and one who makes 500 catches of it have done the same amount
of juggling; the app treats them as incomparable. What is missing is a
conversion: **how fast a pattern runs**, in catches per minute.

The conversion is also what #123's import needs. A records site claims an
endurance record in time ("3:30:00") and a short pattern in catches, which is
the honest way round, and importing both into one library only works if a rate
relates them.

## Decisions

### A pattern has a rate, computed from the siteswap

`pkg/siteswap/rate.go` gives every parsed pattern a `CatchesPerMinute`, from the
juggling arithmetic rather than a table:

1. A throw of height `h` is in the air for `h - 2·dwell` beats, with
   `dwell = 0.5` beats.
2. How long that flight lasts in seconds grows with the pattern: a juggler of a
   higher pattern throws higher, and disproportionately so, to make room. Hang
   time is `0.72s · (h/3)^0.74`, the two constants fitted to the run records
   on juggling-records.com in catches per second (3 balls 2.84, 4 balls 3.30,
   5 balls 3.68, 6 balls 3.97, 7 balls 4.66). A first draft calibrated on a
   3-ball cascade alone with a square-root curve read 5 and 6 balls 12% and 19%
   too fast.
3. The tempo is set by an **effective height** halfway between the pattern's
   average throw (its prop count) and its highest one. The highest throw bounds
   the tempo from above -- every beat has to leave room for it -- and the
   average from below, so a pattern that goes high now and then (531, 97531)
   sits in between.
4. Catches per minute is then the beat rate scaled by the catches one period
   makes over the beats it takes (`CatchesPerPeriod`, already in the library).
   A sync period is two beats per throw pair; a passing pattern counts every
   juggler's catches, the way a passing record is claimed.

It reads 3 → 167, 4 → 202, 5 → 228, 7 → 267, 441 → 186, 531 → 202 catches a
minute, each of the five records within 5% and in the right order, which is
what a conversion needs. A pattern that catches nothing (`0`, `2`) has no rate, and no
conversion is offered for it.

A lookup table seeded from juggling-records.com's data would be better than a
formula, which is why #203 asks for it -- but the data comes with #123, and a
formula covers every pattern a user can type, including the ones no records site
has ever seen. The model is one function with named constants, so swapping in
measured numbers later is a change of defaults, not of design.

### Three rates, in order of authority

`service.TrickRate` resolves, per user and trick:

| Source | Where from |
| --- | --- |
| `manual` | a rate the user set by hand (`trick_rate`) |
| `runs` | the rate their own both-ways runs show |
| `pattern` | the siteswap's own rate |

The first one present wins, and the response carries all three so the UI can
say which it is using and offer the others.

**`runs` comes from a run measured twice.** A user who logs one run as both 2
minutes and 300 catches has told us their own rate for that pattern. That is
one catches log carrying the run's time in a new nullable
`practice_log.duration_seconds` (migration 29), and the measured rate is
`sum(catches) / sum(seconds)` over every such log: summed rather than averaged
per run, so the longer runs (where the tempo is steadiest) weigh more. Runs
under the floor below are left out.

An earlier draft stored the run as two rows, one per metric, tied by a
`run_id`. It was dropped in review: a run is one thing to the user, so deleting
one of its two rows left the other behind, and any total over both metrics
counted the run twice. The stats still fold each metric on its own: the
`practice_reading` view turns every log into the readings it holds (a timed
catches log is a catches reading and a duration reading), and the stats,
criteria and activity queries read from it. Each reading is marked `alone` when
its log measured nothing else; a goal estimates from the other metric's lone
readings only, so a run measured both ways counts once, by its own value.

**`manual` is a table, not a column on `tricks`.** A rate is personal state per
(user, trick), like `trick_review`: a built-in trick is not the setter's to
edit, and two users juggle the same trick at their own speeds.

### Only where it means something

- **Nothing under 10 seconds converts** (`MinConvertibleSeconds`). The first
  seconds of a run go on getting the pattern going, so below that the rate says
  more about the start than about the juggling. The floor applies in both
  directions: a catch count whose implied duration is under 10s does not convert
  either.
- **An estimated catch count is shown from a minute up**
  (`MinEstimateSeconds`). Between the two bounds a conversion is still made -- a
  goal has to be read one way or the other -- but the figure is too rough to put
  in front of the user as a number of catches.
- A converted value is always marked: `~240` rather than `240`, and
  `GoalBody.estimated` says the figure came through the conversion.

### Goals read both metrics; bars do not

A goal's stat is read over the logs of **both** metrics, the other one converted
into the goal's own, so a duration log can meet a catches goal and the other way
round. `best` takes whichever reading is better, `total` adds them, and `mean`
is rebuilt from the two sums over the attempts behind them (the two metrics'
means cannot be averaged). `Achievements` replays the same rule log by log,
which is the stricter reading: a run too short to convert is left out rather
than folded into a total.

Bars stay single-metric. A bar is a within-session gate whose crossing ticks a
plan entry off, feeds the review grade, and (for a total-duration bar) rings an
alarm the client predicts from the clock (docs/adr/0002). Those need the exact
reading the user is watching, not an estimate, and the log form already says
when a log is in the metric the bar does not read.

### Across users, the pattern rate only

A comparison between users -- a shared record, a ranking -- must use
`PatternRate`, never a user's own measured or hand-set rate, so that what is
being ranked is the juggling and not the conversion. Nothing ranks across users
today; `TrickRate.Pattern` is carried separately from `CatchesPerMinute`
precisely so that when something does, the rate it has to use is the one already
to hand.

## Consequences

- A goal can be achieved by logs in the other metric, so goals that read as open
  before this change may read as achieved after it. This is the point of #203,
  and the figure says it is an estimate.
- `trick_rate` is tiny and hard-deleted; clearing a rate carries no history
  worth tombstoning.
- `practice_log.duration_seconds` is only allowed on a catches log, so a run's
  pair of readings lives in one place. A summary's time is the total of its
  attempts; its best and worst single attempt in time are unknown.
- The records section is one card: the best is the longer run once the rate puts
  the two bests on one scale, with the other reading as its estimate.
