# ADR 0010: Private image storage

Proposed · 2026-12-08 · #427, #413, #407

Store image bytes in a private bucket and ownership and attachments in
Postgres. The Go server sanitizes uploads. Attaching an image to a profile
or list determines who can see it.

Recheck access on every `/media/` request, including admin privileges
for shared list headers. Conditional caching lets visibility changes
revoke access. Immutable caching would bypass that check.

`internal/blobstore` supports a local directory for development and tests.
Scope production credentials to the media bucket.
