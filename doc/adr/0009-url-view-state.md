# ADR 0009: View state in the URL

Accepted · 2026-12-07 · #137

Use `useUrlState` at page level so shared links, reload and Back restore
the same view. Register codecs and defaults in `urlParams`. Pass values
and callbacks to reusable components so a dialog can use the same table
without changing the URL.

Replace history entries for edits and push for tab changes. Keep drafts,
selections and device location out of links. Store device preferences
locally.
