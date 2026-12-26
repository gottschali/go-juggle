# ADR 0008: Local camera replay

Proposed · 2026-12-06

Keep a bounded ring of encoded video in Video Tracker to limit memory
on phones. Buffer longer than the display delay so the juggler has time
to reach the screen. Stopping creates a local MP4 for replay, download
or analysis.

Find the runs of juggling while filming, so that Stop can open on the
last drop at once: scanning the replay takes about a third of its length
on a laptop. A run is movement above the head, read from ten small
frames a second and one look by the pose model. Patterns that stay below
the head are not found. Phones scan after Stop by default until the cost
in battery and frame rate is known.

Keep private clips out of trick links, sync and exports. Anyone who can
read or copy a shared trick can retain the full link. Browser storage
is shared across accounts using the same browser profile.
