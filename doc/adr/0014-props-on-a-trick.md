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
