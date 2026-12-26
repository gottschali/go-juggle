# ADR 0008: Local camera replay

Proposed · 2026-12-06

Keep a bounded ring of encoded video in Video Tracker to limit memory
on phones. Buffer longer than the display delay so the juggler has time
to reach the screen. Stopping creates a local MP4 for replay, download
or analysis.

Keep private clips out of trick links, sync and exports. Anyone who can
read or copy a shared trick can retain the full link. Browser storage
is shared across accounts using the same browser profile.
