# ADR 0014: Props and records

Proposed · 2026-12-19 · #278, #283, #123, #206

One trick can have separate records for balls and clubs. Keep the review
schedule per trick. An unspecified prop has different meanings:

- A log inherits the trick's prop through `practice_reading`. Preserve
  that value before merging tricks so historical records stay accurate.
- A goal or plan entry accepts logs with any prop.
- A trick matches every equipment filter.

Session summaries distinguish the prop entered on the log, even when
an omitted prop would resolve to the same value.

Records sites split clubs and rings by how they are thrown. A plain club or
ring entry brings its records to the ball entry's trick. One thrown its own
way ("3 club cascade in doubles") is a trick of its own (ADR 0011): its
prop, its spin in the stored animation, and a `variation` of the plain
trick. Its records are not kept: `pattern_record` has no spin.

A list can be for a prop, which says nothing about its tricks: a plain 441
is one trick on the ball list and on the club list. Opened from a list for
clubs, it is shown and logged with clubs. A trick with its own prop keeps
it. Built-in names that count balls follow: "Five Club Cascade".
