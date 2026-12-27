# ADR 0004: Guest accounts and offline practice

Accepted · 2026-11-03 · #134, #245

Guests use the same server APIs as registered users. Creating a guest
requires a connection. The session cookie is the only way back in.
Upgrading keeps the user ID and rotates the token. Signing into an
existing account offers a merge or discard.

Queue session and log writes in IndexedDB even when online. A response
can be lost after commit. Store IDs and times when the user acts so
retries preserve identity and timing. The first session end wins.
Late logs still count.

One tab replays writes in order for the same user. A rejected write
blocks only its dependants. Overlay pending writes on reads and update
the cache before removing an entry so refetches cannot hide logs.
