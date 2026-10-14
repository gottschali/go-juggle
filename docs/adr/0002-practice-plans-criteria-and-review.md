# ADR 0002: Practice plans, criteria, and spaced repetition

- Status: proposed
- Date: 2026-10-11
- Issues: #136 (practice queue), #119 (practice routines), #84 (spaced repetition)

## Context

Three open issues describe what turned out to be one feature seen from three
sides. Each is an **ordered list of trick entries with a target and a
done/not-done state**; they differ only in where the entries come from:

| Issue | Really is |
| --- | --- |
| #136 "Up next" queue | the plan of the next, not-yet-started session, filled by hand |
| #119 practice plan | the same plan, once the session is running |
| #119 template | a blueprint that stamps out a plan |
| #84 spaced repetition | a scheduler that proposes entries for a plan |

So #84 is not a screen of its own: it is a source feeding the same plan. The
reverse direction (#119's "save the review queue as a routine") is rejected.

A crude version of #84 already ships: `trick_snoozes` (migration 13) plus the
`LeastRecentlyPracticedTricks` query behind "Haven't practiced in a while". A
snooze is already "push this trick's next appearance out by `snooze_days`", and
the widget is already "order by when it should come back". Landing #84 beside it
would leave two competing notions of when a trick resurfaces.

## Decisions

### Sessions gain a state

`practice_session` gets `status` (`planned` | `active` | `done`) and a nullable
`scheduled_for`. A plan is therefore a session that has not started, which is
what makes "pick a planned session when you start logging" possible.

- `started_at` becomes **nullable**, set when the session starts, with
  `CHECK ((status = 'planned') = (started_at IS NULL))`. The alternative -
  keeping it NOT NULL and filtering `status <> 'planned'` in the stats queries -
  was rejected: `DailyActivity` and `ActiveDays` count sessions by `started_at`,
  so one forgotten filter would let a plan made on Tuesday for Saturday light up
  Tuesday on the heatmap and keep a streak alive with no catches. A NULL cannot
  be forgotten.
- Planned sessions **are** shown on the heatmap, as a distinct upcoming marker
  on `scheduled_for`, and never counted in the streak.
- A scheduled date that passes unused leaves the session `planned`, shown as
  overdue, and still offered first next time. It is never rolled forward
  silently.
- The `/practice-sessions` routes are sessions that happened: a plan reaching
  one is a 404 rather than a session whose start time reads as the zero date.
  The exception is `PATCH /practice-sessions/{id}`, which sets only `location`
  and `note` -- the two fields a session carries from the moment it is planned,
  neither of which needs it to have started. Where you are going to practise and
  what the session is for stay editable right up until it is run.

### "Up next" is a planned session without a date

#136 needs no table of its own: adding a trick to the queue appends to the
user's undated planned session, creating it if there is none. One mechanism, and
"carry the unfinished entries forward" is an `UPDATE` of `session_id`.

Tricks sitting in the queue stay available as **suggestions** when building any
other session, so a hand-built session can pull from the queue rather than
having to adopt it wholesale.

### `plan_item`

```
plan_item (
  id, user_id, session_id, position text COLLATE "C",
  kind plan_item_kind,          -- 'trick' | 'note' | 'review_slot'
  trick_id uuid NULL,           -- NULL for note and unresolved review_slot
  note text NULL,
  -- criterion override, NULL = use the trick's criterion
  metric, stat, comparator, target, side,
  alarm boolean,                -- ring when a duration gate is crossed
  ...audit
)
```

- Ordering reuses `internal/fracindex` and the dnd-kit UI, like
  `trick_list_items`.
- `kind = 'note'` covers "stretch 5 minutes" without inventing a trick. Storing
  warmups as rows in `tricks` (floated in #119) was rejected: `tricks` enforces
  `name IS NOT NULL OR siteswap_id IS NOT NULL` and a unique `(owner_id, name)`,
  so a warmup would occupy a library slot and surface in search, the picker and
  the staleness suggestions forever.
- `kind = 'review_slot'` is #119's "reserve space for a spaced-repetition
  routine": an entry with no trick, filled by the scheduler when the session
  starts.
- Nested plans are out of scope.

### `practice_criterion`: the bar for a trick

At most one live row per `(user_id, trick_id)` - the baseline that says what
counts as a successful practice ("50 catches").

```
practice_criterion (
  id, user_id, trick_id,
  metric metric,          -- catches | duration
  stat criterion_stat,    -- best (default) | mean | total | count
  comparator comparator,  -- gte (a target) | lte (a limit)
  target numeric,
  side hand_side NULL,
  ...audit
)
```

- Same **shape** as a *stat* `goal`, deliberately a separate entity: a goal is
  an ambition that is reached once (`achieved_at`); a criterion is a recurring
  bar that is tuned over time. It carries none of `goal`'s one-shot machinery
  (`achieved_at`, `deadline`) and no `window_sessions`, since a criterion is
  always read over the single session being graded.
- There is no custom (free-text) criterion, though `goal` grew one in migration
  21. A custom goal is deliberately the kind that nothing logged can meet, so
  only its owner ticks it off; a criterion has to decide an entry's doneness and
  derive a review grade unprompted, so it must be machine-evaluable. Wanting a
  free-text bar on a trick is wanting a goal.
- Evaluated **over one session**: by default `MAX(max_value)` of that session's
  logs for the trick (and side) `>= target`.
- `stat` is `criterion_stat`, its own enum rather than `goal`'s: `best`
  (`MAX(max_value)`), `mean` (`SUM(sum_value)/SUM(attempts)`), `total`
  (`SUM(sum_value)`) and `count` (`SUM(attempts)`). All four fold out of the
  stored columns at either grain. A median was asked for and rejected: a
  `grain = 'summary'` log keeps only `attempts`, `sum_value`, `max_value`,
  `min_value`, so there is no distribution to take a median of, and the stat
  would silently work only for sessions logged attempt by attempt.
- Adding `total` and `count` to `goal_stat` instead was rejected. `count` is
  meaningless outside one session, `goal` has no use for either, and
  `ALTER TYPE ... ADD VALUE` is a change no Down migration can undo - a steep
  price for sharing a name with an enum whose values have diverged. The
  separate type also replaces the `CHECK (stat <> 'total')` the criterion
  tables would otherwise need.
- When a trick has no criterion, the UI **suggests** one from past logs; it is
  stored only once the user accepts it. Adjusting it is one tap ("too easy" /
  "too hard").

### The override decides doneness, the baseline decides the schedule

A plan entry may carry its own bar (an easy one for a warmup, a hard one for a
focused session). That override decides whether the **entry** is ticked off.
Grading for spaced repetition always compares the achieved value against the
trick's **baseline** criterion, so a deliberately easy warmup bar cannot inflate
review intervals, and a focused session needs no special case: beating the
baseline by a wide margin already derives as `easy`.

An entry leaves the plan when its bar is met. A log that misses it leaves the
entry open, and it carries forward into the next plan.

### Session score is derived, never stored

`done` sessions show "how well achieved" and `active` ones "how much achieved so
far": the share of plan entries whose bar was met, recomputed on read, the way
`GoalService.WithProgress` already works. Fixing a log afterwards corrects the
score instead of leaving a frozen number behind.

### `trick_review` absorbs `trick_snoozes`

```
trick_review (
  user_id, trick_id,
  due_at timestamptz NOT NULL,
  interval_days integer NULL,   -- NULL until the first grade
  ease numeric NULL,
  lapses integer NOT NULL DEFAULT 0,
  excluded boolean NOT NULL DEFAULT false,
  last_reviewed_at timestamptz NULL,
  PRIMARY KEY (user_id, trick_id)
)
```

- Snoozing becomes `due_at = now() + snooze_days`, so
  `user_settings.snooze_days` stays on as the length of that push.
  `trick_snoozes` is dropped and only its **unexpired** rows (`until > now()`)
  are carried over: `DeleteExpiredSnoozes` treats a past `until` as "hides
  nothing", while a past `due_at` means "due now", so migrating lapsed snoozes
  would promote exactly those tricks to the top of the review list.
- Two tiers, one list: tricks with a real schedule rank by `due_at`, tricks that
  have never been graded fall back to the existing staleness ordering. So the
  scheduler needs no bootstrapping period to be useful.
- Opting a trick out of review is `excluded` here, not a tag: tags are a
  property of the trick in the library, while review state is per user.
- A snooze and an opt-out share the row, and on a never-graded trick both look
  like "a row with no interval". Undoing a snooze therefore has to check: it
  drops the row only when the trick is not opted out, and otherwise lifts the
  snooze by making the trick due again. Opting out is a decision about whether
  the trick is reviewed at all, and undoing a month's snooze must not reverse
  it.

### Grading is a replayable event log

```
trick_review_event (id, user_id, trick_id, graded_at, grade, source,
                    log_id NULL, session_id NULL)
  grade  review_grade -- 'fail' | 'hard' | 'good' | 'easy'
  source review_source -- 'derived' | 'manual'
```

- A trick with a criterion is graded automatically from the session's logs; a
  trick without one, or a user who disagrees, gets manual Fail/Hard/Good/Easy.
- The derived grading runs when the **session ends**: every log is in by then,
  and the bar is read over the session as a whole rather than per log. It skips
  a trick that already has an event for this session, so ending a session
  twice, or correcting its logs and ending it again, cannot push the interval
  twice -- and a grading that fails is safe to retry. `session_id` on the event
  is what makes that check possible.
- Storing the grade as a column on `practice_log` was rejected: a grade is not a
  property of a measurement, it must be possible without a log, and deleting a
  log would silently rewrite the schedule's history.
- The interval update is an SM-2-style pure function in `internal/service`,
  unit-testable without a database.
- A trick with neither a criterion nor a manual grade has no schedule. It still
  appears in queue suggestions on staleness, where any log counts as practice.
- A bar reads **one** metric and, when it is one-sided, one hand. A session that
  holds nothing the bar can read -- catches logged against a "ten minutes in
  total" bar -- leaves the trick **ungraded**, not failed. Reading the missing
  value as zero would be the one case where practising a trick pushes its
  interval the wrong way, so the trick waits for a log its bar can read. The log
  form offers the bar's own metric by default and says so when another is
  chosen, which is what keeps this from being the common case.

### Review slots are filled on demand

A `review_slot` is an entry the scheduler fills from the due queue, and it is
filled when asked for, not when the session starts. A plan that rewrites itself
the moment it is opened would be a plan the user cannot trust; proposing entries
is the scheduler's job, deciding is not. Filling is therefore a request of its
own, and a plan whose slots are never filled is simply a plan with a gap in it.

- Filling sets `trick_id` and flips `kind` to `trick`, as
  `plan_item_trick_kind` requires. The entry is then an ordinary one: it can be
  reordered, given an override, or dropped, and nothing has to know it arrived
  from the queue.
- Tricks the plan already names are passed over, so filling cannot ask for the
  same trick twice.
- Slots left over when the queue runs dry stay empty rather than being removed:
  an empty review queue is good news, and a vanished entry would look like a
  bug.

### The schedule is inspectable on the trick page

A spaced-repetition schedule that cannot be examined is impossible to trust or
debug, and `trick_review_event` already holds the history. The trick page gets a
section, **collapsed by default** (it is machinery, not everyday reading),
showing:

- the current schedule: next due, interval, ease, lapses, and whether the trick
  is excluded from review;
- the grade history: when, which grade, derived or manual, which log it came
  from, and the interval it produced;
- the actions: grade by hand, snooze, exclude, and edit the criterion.

So `trick_review_event` stores the resulting `interval_days` and `due_at`
alongside the grade. It is denormalized - the interval function could recompute
it - but a stored snapshot is what makes the history readable after the
algorithm is tuned.

### Merging two tricks has to carry the new tables

`TrickService.Merge` (`internal/db/queries/trick_merge.sql`) is one query per
table hanging off a trick, so each table here adds to it, and a forgotten one
drops user data silently at merge time.

- `practice_criterion` and `trick_review` are one row per `(user, trick)`, like
  `trick_snoozes`: copy the source's row only where the target has none, so the
  bar and the schedule tuned on the trick that was kept both survive. The
  `CopyTrickSnoozesTo` / `DeleteTrickSnoozesOf` pair is replaced by the
  `trick_review` equivalent, not kept beside it.
- `trick_review_event` is append-only history with no unique key, so every row
  moves to the target. The grades stay readable and the schedule is not
  recomputed from them.
- `plan_item` and `practice_template_item` move like `trick_list_items`, minus
  the conflict handling: there is no `(plan, trick)` uniqueness to defend, since
  the same trick may appear twice in one plan (a warmup entry and a focused one,
  with different overrides), so a plain `UPDATE` of `trick_id` suffices.

### Volume and time are bars too

"Enter ten attempts at 5 ball" and "ten minutes of 4 ball warmup" are the two
building blocks #119 sketched as "target reps or duration" and "3 sets of 50".
Neither needs a new `plan_item.kind`: both are the criterion override with a
different `stat`.

| Asked for | Bar |
| --- | --- |
| 10 attempts at 5 ball | `count`, `gte`, 10 |
| 10 minutes of 4 ball | `duration`, `total`, `gte`, 600 |
| at most 15 minutes of 7 ball | `duration`, `total`, `lte`, 900 |
| 50 catches of 5 ball | `catches`, `best`, `gte`, 50 |

Adding `rep_gate` and `duration_gate` kinds was rejected: a kind says what an
entry *is* (a trick, a note, a slot the scheduler fills), and all four rows
above are the same thing - a trick to practice - differing only in what counts
as having practiced it. Separate kinds would also need their own target columns
beside the override ones that already exist.

`count` sums `attempts`, not rows. "Ten attempts" logged as one summary of ten
counts the same as ten observations, so the gate measures the practice rather
than how the user chose to type it in.

A volume bar grades pass or fail and nothing between. Doing three times the
reps asked for says the user put in three times the work, not that the trick
has become easy, so reading an interval out of the margin - as `best` and
`mean` do - would stretch the schedule for exactly the tricks being drilled
hardest.

### A target is open until reached; a limit is a budget

The comparator already allows both directions, but they mean genuinely
different things on a plan entry, and the duration cap is what forces the
distinction:

- **`gte` is a target.** The entry is open until the session reaches it and
  ticks itself off when it does.
- **`lte` is a limit.** Nothing can be achieved, so it never ticks itself off:
  "at most 15 minutes of 7 ball" is satisfied for as long as it is respected,
  and *breached*, not failed, once it is crossed.

Collapsing the two into "the bar is met" was the tempting mistake: a limit is
met at zero, so the entry would leave the plan before the user had thrown
anything. Breaching a limit does not fail the session either; it is the point
at which the entry is over.

For the session score, a limit entry counts as met unless it was breached.

### The alarm belongs to the duration gate

A duration gate is the one bar whose crossing is a moment the client can
predict from the clock instead of waiting for the next log, so it is the one
that can ring: at ten minutes so the warmup ends, at fifteen so the 7 ball work
stops. One `alarm` flag on the entry, constrained to `metric = 'duration' AND
stat = 'total'`, rather than a user-wide setting - the ring is wanted on the
7 ball cap and not on every entry.

Timing a single run is a stopwatch, which is #130 and a different feature: it
measures one throw-to-drop, while a gate measures a session's worth of them.

### Logs are not attributed to plan entries

A plan may hold the same trick twice - ten minutes of 4 ball as a warmup, then
a focused entry at a real bar - and nothing says which log belongs to which
entry. Every entry for a trick reads the same session aggregate.

This is deliberate; a `practice_log.plan_item_id` was rejected. It would make
every quick log a question ("which entry was that?"), and the aggregate answers
the entries correctly anyway: the lower warmup bar is reached first, a limit
applies to the trick's whole time in the session however many entries mention
it, and fixing a log afterwards corrects every entry at once.

### Plan item ids come from both sides, on purpose

ADR 0001 has the client mint primary keys, and `newV7` in
`internal/service` is the standing exception: the server names rows it
creates on the client's behalf, as it already does for a fork's copied links
and everything the JIF importer ingests. Stamping a template into a plan is
that case - the client asks for a session and cannot know how many entries
the template holds - so those `plan_item` ids are server-minted.

Entries added by hand are client-minted, as every other create is, and #134
(offline practice) makes that compulsory rather than conventional: a plan
built with no server to ask has to name its own rows.

So `plan_item.id` has two origins and that is not a defect to tidy up later.
The guarantee it does not weaken is retry safety: "start a session from this
template" carries a client-minted *session* id, so a repeated request
collides on that key and rolls the whole transaction back, derived entries
included. The parent key guards the children.

Client-minted ids are checked to be UUIDv7 at the edge (`parseNewUUID`), not
merely well-formed. The server takes the client's word for what a row is
called, and a v4 would quietly cost the primary-key index its append
ordering with nothing failing. Ids that only *refer* to an existing row are
not version-checked: what is stored is already named, and a wrong one is a
404.

### Templates

`practice_template` + `practice_template_item` mirror `practice_session` +
`plan_item`, including the per-item criterion override (this is #119's "local
goal", persisted so it can be tuned).

- Created from a finished session ("save as template"), from a `trick_list`, or
  by hand; freely editable afterwards. Seeding copies in one transaction: half a
  routine is worse than none, because the user would have to work out which half
  is missing.
- Stamping a template copies its entries' `position` keys verbatim, so the
  routine's shape survives exactly, and sets `practice_session.template_id`. The
  copies' ids are server-minted, like a filled review slot's, since the client
  asked for the routine and not for a list of entries.
- A template entry may be a `review_slot` too: "warmup, three review slots,
  cooldown" is a routine, and it is the scheduler and the blueprint meeting in
  the one place they can.
- Starting a log offers a planned session (preselected when `scheduled_for <=
  today`) or a template, and the resulting plan can still be edited before and
  during the session.
- Sharing templates is intended but deferred; when it lands it reuses
  `list_visibility`.

### Not built on `trick_lists`

A plan item carries a criterion override, a kind, and a session; a list item
carries membership and order. The ordering machinery (`fracindex`, the dnd-kit
UI) is shared, the tables are not. Seeding a plan or template from a list is a
conversion, not a join.

## Consequences

- `practice_session` grows a state, so every place that treats "no `ended_at`"
  as "running" has to distinguish `planned` from `active`, and the stats queries
  must ignore sessions that never started.
- Streaks and the heatmap stay honest by construction (NULL `started_at`), at
  the cost of a nullable column that older queries assumed was always present.
- "Haven't practiced in a while" becomes one ranked list over both tiers, so the
  widget keeps working for users who never set a criterion.
- Four new tables (`plan_item`, `practice_criterion`, `trick_review`,
  `trick_review_event`) plus two for templates, and `trick_snoozes` goes away.
- Two vocabularies for "which statistic" now exist, `goal_stat` and
  `criterion_stat`, and deriving a criterion from a goal has to map between
  them. The alternative was an irreversible `ALTER TYPE`.

## Open questions

- How many `review_slot` entries a plan gets by default (filling them is now
  on demand, see above; how many a new plan starts with is a UI default nobody
  has had to pick yet).
- Whether review ordering should use prerequisite depth from
  `trick_references (kind = 'prerequisite')`, as #119 sketched, or just due date
  and difficulty.
- Whether a criterion should ever be derived from an existing stat `goal` on the
  same trick (a custom goal has nothing to derive from), instead of being set
  independently.
- Whether a breached limit should stop that entry's timer on its own, or only
  ring and leave it to the user.
