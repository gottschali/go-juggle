# ADR 0014: Props on a trick and its logs

- Status: proposed
- Date: 2026-12-19
- Issues: #278 (props and variants), #283 (animation settings), #123 (importing records), #206 (bars per hand)

## Context

A siteswap says nothing about what is thrown. The same 3 cascade is done
with balls, clubs or rings, and 7 clubs is a very different achievement from
7 balls. Today a trick has a prop count (`tricks.num_props`) and no prop,
and community names may not carry one (ADR 0011, "no prop word"), so a
juggler who does both has nowhere to say which.

Two ways out pull against each other:

- Records sites such as juggling-records.com split a pattern by prop. For a
  leaderboard, and for a juggler who logs a lot, that is right: clubs and
  balls are separate records, separate goals and separate entries in a
  routine.
- For one's own library, three pages for the same cascade is clutter, and
  for someone who logs little, one trick done with whatever is at hand is
  all they need.

ADR 0011 section 8 already settles variants: a variation that changes how
the trick is done (isolated, doubles, pancake rings) is its own trick,
linked to its base by the `variation` reference, with its own `animation`.
It leaves the prop as a separate, additive change. This is that change.

## Decisions

### 1. One trick for every prop

The prop is not part of a trick's identity. The library keeps one cascade;
the prop is a dimension of what is done with it: logs, goals and plan
entries. The trick page toggles between the props the trick was logged
with. A leaderboard can still split by prop, because it reads logs.

### 2. A fixed list of props

`prop_kind` is a Postgres enum of the kinds in `apps/web/src/lib/props.ts`:
balls, clubs, rings, diabolo, poi, hoop, bounce, plates, other. There is no
free-text prop. Anything the list lacks is `other`, or is said in the
trick's name or description with the prop left empty. Adding a kind later is
one `ALTER TYPE ... ADD VALUE`; removing one is not cheap, so the list
starts with the kinds that already have icons.

### 3. Optional on the trick, optional on the log

`tricks.prop` is the prop a trick is done with, or NULL for a trick done
with anything. It is part of the trick's public entry, like its
animation.

`practice_log.prop` is the prop a log was juggled with, or NULL for a log
that did not say. A log counts as its own prop if it has one, else as the
trick's, else as none. The `practice_reading` view resolves this, so stats,
records and goals read one column and never repeat the rule.

Existing logs are not backfilled, except where the juggler had already
said it the only way there was: a tag of their own named balls, clubs or
rings on the trick, which the profile's prop mix read. Every other log did
not say, so it follows the trick. Changing a trick's prop moves its unsaid
logs with it, which is accepted for the same reason. Merging tricks is the
exception: a source trick's unsaid logs take its prop before they move, so
they keep counting as what they counted as.

### 4. The prop changes the record

Records, stats and goal progress are kept per resolved prop. A trick whose
logs all have one prop (or none) shows a single set of records, exactly as
today. The trick page shows a prop toggle only once there is more than one.

A session holds one summary log per trick, metric and prop, so balls and
clubs of the same trick in one session are two summaries. The comparison is
on the log's own prop: a summary that did not say and one that names the
trick's prop are not treated as the same.

### 5. Goals and plan entries name a prop the way they name a hand

`goal`, `plan_item` and `practice_template_item` get a nullable `prop`. With
one, only logs of that prop count; without one, every log of the trick
counts, the same as a target without a side. Note the difference from a
log: a log that does not say counts as the trick's prop, a target that
does not say counts every prop. On the trick page a new goal takes the
shown prop only once the trick is logged with more than one, so a juggler
who sticks to one prop never meets the distinction. A log's and a goal's
prop can be changed afterwards when editing it, which is also how older logs
that did not say are sorted out one by one. A routine can hold the same
trick twice, once per prop, since plan items are unique only by position.

### 6. Bars and the review schedule stay per trick

`practice_criterion` and `trick_review` are not keyed by prop. A bar may
name a prop, as it names a hand, since it shares its shape with a plan
entry's; there is still one bar and one schedule per trick. Bars are little
used yet; reviewing the same trick on separate schedules per prop is
deferred until someone asks for it.

A plan entry's prop is part of its own bar, as its hand is: an entry for
clubs carries a bar of its own.

### 7. Filtering by prop keeps the tricks done with anything

The library's filter and a session's constraints can name prop kinds. A
trick with one of them matches, and so does a trick without a prop, since
it is done with anything; only a trick set to another prop drops out. A
filter on the props one has logged a trick with is a practice filter, and
is left for later.

### 8. A juggler says which props they juggle

The juggler profile holds the props a juggler juggles, in their order, and
a public profile shows them. Prop pickers offer them first, before the
props this browser picks most, and the trick library starts filtered to
them when its link names no prop filter. Clearing the filters shows every
trick for that visit (`propKind=any`). An onboarding step may set them
later.

### 9. Outside records, imports and the animator follow

- `pattern_record` gets the prop in its key, so a leaderboard compares
  clubs with clubs; the records shown on a trick page are those of the prop
  it shows, balls for a trick shown with none. `recordsync -prop clubs`
  (or rings) reads the site's club or ring list into the same seed file,
  balls first. A plain club or ring entry's siteswap is the ball entry's
  trick, so it only brings its records. One thrown its own way ("3 club
  cascade in doubles", which is how the site splits nearly all club
  patterns) is a trick of its own, as ADR 0011 section 8 has it: its prop,
  its spin in the stored animation, and a `variation` of the plain trick.
  Its records are not kept: `pattern_record` knows a siteswap and a prop,
  not a spin (amended 2026-12-26).
- Importers (#123) map their prop onto `prop_kind`: a prop column, else
  the word after the count in the trick's name ("3 club cascade"). Rows
  that differ only by that word are one trick, named without it.
- A trick's prop is the animator's default prop when its stored animation
  names none and the animator draws it (balls, clubs, rings), and the
  animator's prop choice uses the same icons as the log form.

### 10. A list can be for a prop

`trick_lists.prop` is the prop a list is for, or NULL for any. It says
nothing about the tricks themselves: a plain 441 stays one trick, done with
anything, on the ball list and on the club list. Opened from a list for
clubs it is shown and logged with clubs; a trick that names its own prop
keeps it (added 2026-12-26). The built-in names that count balls ("Five Ball
Cascade") are shown with that prop too: "Five Club Cascade".

## Open

- Whether the log form always shows the prop picker, or only once a juggler
  has picked a prop other than the trick's. Built one way first and decided
  on a visual review.

## Order

1. `prop_kind`, `tricks.prop`, `practice_log.prop`, the view, the summary
   key; the prop picker in the log form; records and stats per prop.
2. Goals, plan items and template items.
3. The library filter by prop and the constraints, the animator default
   and its picker. The community catalog's filter, which the server runs,
   follows.
4. `pattern_record` and `recordsync` for clubs and rings; import mapping.
