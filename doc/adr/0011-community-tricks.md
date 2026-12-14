# 0011: Community tricks, visibility and curation

Status: proposed (draft for review)

Refs #367, #278, #280, #243. Decides #152 (keep) and #290 (separate, unblocked by #291).

## Context

Every trick is owned by one user (`tricks.owner_id`), unique on `(owner, name)`. A user can read another's trick only while it sits on a public list. The built-in tricks belong to a system account. Logs, goals, notes, ratings, review schedules and tags are already per-user rows pointing at a `trick_id`, so logging on a trick someone else owns already works.

What goes wrong:

- Duplicates. Every user who wants "3 ball cascade" makes or forks their own. Fork keeps no link to its source. Imports add more.
- A newcomer is told to "fork the tricks you want" (`LibraryOnboarding`). That is jargon, and it creates a copy where a reference would do.
- A trick on a link-only shared list is not readable (#367).
- Nobody can make one trick shareable without publishing a whole list.
- A public trick's content is whatever its owner last typed, and there is no path to correct it.

Goal: one canonical, community-maintained trick that everyone logs against and annotates privately, a very low-friction path for a beginner, and private tricks that stay trivial to create.

Production has only a handful of user-created tricks besides the owner's own, so the migration can stay small and nothing here needs a gradual rollout.

## Decision

### 1. Two kinds of trick, one table

`tricks.visibility` is `private` or `public`. There is no link-only tier for a single trick: private, public, or readable in the context of a list a visitor can open.

Publishing hands the trick to the **community**: `owner_id` becomes the community account (the existing system account), `visibility` becomes `public`, and the author is recorded in `published_by` (`ON DELETE SET NULL`) with `published_at`. Logs, goals, notes and tags of the author stay where they are, because they key on `trick_id`.

The author does not edit a public trick afterwards. A moderator (an admin, for now only the owner) edits it in place with the normal edit form. Others send a correction through feedback (section 6).

`based_on_id` (nullable, `ON DELETE SET NULL`) records which trick a private one was copied from, so a later "use the community version" or a match suggestion can start from it. `merged_into_id` records where a retired trick went, so old URLs redirect.

### 2. What others can see

| Visible on a public trick | Always private |
|---|---|
| name, siteswap, public description, difficulty, props, animation, links, references | personal trick notes, logs, goals, personal tags, review schedule, your own difficulty rating |

Standalone notes and notes attached to a list entry are list content and follow that list's visibility. They stay on the list when a trick is published.

Records appear only through the juggler-profile setting that already exists, never through the trick.

**Tags are private.** A tag is either a user's own (`tags.owner_id`, assigned with `tagged_by`) or a fixed system tag. Personal tags and their assignments never show on a public trick. A fixed system tag put on a community trick by a moderator (a category) may be shown, since it belongs to the catalog and not to anyone's library.

### 2a. Showing which is which

The existing `PublicIcon` (globe) marks a community trick, already in `icons.ts`. A private trick is the default and carries no marker in tables and pickers, so two entries called "Cascade" are told apart by the globe on the community one.

- Put the globe after the community trick’s name, with a "Community" tooltip. Keep difficulty in the edit form and filters.
- The library page has two scopes, a tab "My library | Community". The Community tab is the catalog: public tricks sorted by popularity, with an Add button on each row. No new page.
- In My library, the Filters dialog has a visibility toggle: All, Private, Public. Per the app's UI rules it lives in the dialog, not on the page.
- The trick page of a public trick is split by a ruler. Above it is the community entry: name, siteswap, public description, links, animation. Below it, under "Only you", are notes, your difficulty rating, goals, logs and tags. A private trick has no ruler. When the juggler profile shows records publicly, the logs area carries a small line saying so, because the profile setting, not the trick, controls that.

### 2b. Naming scheme for public tricks

Private names are free text. A public name is checked when publishing and when a moderator edits it, and the publish dialog proposes a cleaned name the author can accept or change.

1. **A name that only restates the notation is not a name.** `3 ball 441`, `2011`, `3 ball 12345` and `3 ball (2,4x)(2x,4)` become nameless tricks (name empty, siteswap set), shown by their notation. The importers apply this rule too, so juggling-records and Juggling Edge imports stop producing near-duplicate "names".
2. **A name is what jugglers call the trick**: `Cascade`, `Mills Mess`, `Sync Shower`. First letter capitalised, whitespace collapsed, no trailing punctuation, at most 60 characters, no URL, no `(copy)` suffix, and not all capitals.
3. **No prop word and no leading count.** `3 ball`, `10b`, `balls`, `clubs`, `rings` are rejected with a hint. The number of objects comes from the siteswap and the prop from the log.
4. **Uniqueness is on lower-cased name together with the number of objects**, so `Fountain` can exist for 4 and for 6. Wherever a name alone is ambiguous (pickers, search results) the count is shown next to it.
5. Aliases (so "Three Ball Cascade" finds `Cascade`) are deferred.

Public names that already break the rules are listed once by a script for the moderator. It does not rewrite them.

### 3. Readability

A user can read a trick if they own it, it is public, or it is on a list they may open. A trick link from a link-only list carries the list ID. The server checks that the trick still belongs to that readable list. Adding a private trick to a public list grants read access through the list. It keeps its owner and stays outside the community catalog. Link-only tricks stay out of global search and the readable-trick picker. Personal data (logs, goals, notes) attaches only to the user's own tricks and public ones. From a shared list, "Add to my library" offers the community match first and a private copy second. This fixes the shared-list bug in #367 without publishing anything.

Link-only lists include the owner’s list goals and progress. Public lists hide both, and changing the list back to link-only restores their display.

### 4. Library membership

`trick_library(user_id, trick_id, added_at, archived_at)`, for owned and public tricks alike. Database triggers on logs, goals, list entries, personal notes, tags, practice settings and plan entries add membership. A backfill fills it for existing data. For lists, both the trigger and the backfill use live trick entries in live lists and credit the list owner when they own the trick or the trick is public. Standalone notes, follows, visits and completion ticks do not add membership.

`archived_at` provides a per-user archive (#280). Automatic activity preserves an existing archive date. An explicit add can restore an archived entry. Archived tricks drop out of the default library, training, review and pickers. Their logs, records and goals are kept. Practice and plan pickers start with the library and load the catalog on demand. The library and catalog tabs share the search text. Restore an archived trick from the library or archive to make it available in the finder again. Lists keep their own `archived_at`.

Guest adoption folds duplicate membership rows in the same transaction as the rest of the account. It keeps the earliest add date. If either entry was active, the merged entry is active. If both were archived, it keeps the later archive date. Trick merges apply the same rule to the affected library entries.

### 5. Publishing

One action in the trick's more-actions menu, effective immediately, moderated afterwards. It first shows likely matches (same siteswap, similar name):

- **Use the existing one**: the private trick is merged into it. Logs, goals, notes and tags move.
- **Publish as a variation**: needs a distinct name and a short public description.

The author is told that moderators may edit or merge the public entry, and that credit is kept.

The same dialog serves "Use community version" in a private trick's menu, and the nudge shown when someone creates a trick whose name or siteswap already exists in the catalog.

An author can unpublish only while no other user has the trick in their library, including archived entries. Unpublishing restores private ownership of the same trick and keeps its list entries. A list the author shares can still make the trick readable. If restoring ownership would exceed the personal quota or collide with a private name or unnamed siteswap, the trick stays public until the author resolves the conflict. While other people have it in their libraries, the author can archive their own entry. Moderators can merge community entries. The merge retires the source and redirects its old links.

The existing #243 quotas apply to personal storage and feedback. Publishing requires a registered account. Start with 10 successful publications per account in a rolling 24-hour window. Count successful transitions to public, including republications. Unpublishing and retirement leave the count intact. A merge into an existing community trick uses no publishing slot.

### 6. Correcting a public trick

A "Suggest a change or report" entry in the trick's more-actions menu opens the existing feedback form with the trick prefilled. The feedback table gets a nullable `trick_id` (`ON DELETE SET NULL`), and the admin feedback view links to the trick. The moderator applies the change by hand.

- **Prop count is frozen** on a public trick once another user has it in their library. Moderators can correct the siteswap at the same prop count. Historical logs keep their recorded catches and times, and estimates based on the siteswap use the corrected pattern.
- Structured suggestions (add a link, change a field, duplicate-of) with a queue, and revision history with diffs, are followups.

### 7. Merge

A private merge lets the owner pick the surviving fields. "Use community version" takes an owned private trick and an equivalent public target. When both have siteswaps, they must have the same canonical notation. If either lacks a siteswap, their names must match and both prop counts must be known and equal.

Personal data stays with each account, including for people who practiced the private trick through a shared list. The public target keeps its content and references. Links, descriptions and outgoing references from the private copy stay out of the catalog. References from other tricks are repointed to the surviving trick, with duplicates and self-references removed. The retired trick records `merged_into_id`. Old URLs resolve to the surviving trick for viewers who can read it. A moderator can merge one public trick into another. The target keeps its metadata and publication credit, and public links and references move with the personal data. Merges reject conflicting known prop counts and respect the prop-count lock on the retired trick.

List entries are merged within each list. When only the source has an entry, keep its item ID, position, note, edges and completion ticks and point it at the surviving trick. When both have entries, keep the target entry's ID and position, append the source note if it differs from the current target note, and keep completion for each viewer who ticked either entry. Keep existing edges between surviving items. Redirect source edges to the target in original creation order, skipping duplicates, self-edges and any edge that would introduce a cycle.

### 8. Props and variants (#278)

- A special variation (doubles, pancake rings, isolated) is its own trick, mostly private, linked to its base trick by the existing `variation` reference kind, with the specific animator settings in the existing `animation` column. This avoids a combinatorial catalog.
- A prop switch on logs (ball, club, ring, other, defaulting from the trick) is wanted and compatible with this design, but it is an additive nullable column and does not affect any decision above. It is a separate change.

### 9. Popularity and catalog size

Popularity is the number of distinct users with the trick in their library, computed in the query, used for sorting and never displayed as a number. The catalog sorts by it by default, and the long tail is reachable through search. A "trending" sort (recent additions and logs, recomputed periodically or materialised) is a followup and could lead the catalog as a differentiator.

The initial generated catalog covers prime vanilla patterns with two to five props, a maximum throw of seven and a period of up to four. The seed skips patterns already represented by a public trick: an unnamed one, or one named as the plain pattern (Cascade, Shower, Box). A variation juggled to the same siteswap, such as 441 Mills Mess, does not represent 441. It promotes existing built-in siteswap-only tricks in place, preserving their IDs and history. Generated entries use the usual siteswap analysis, including composition data from #291. At equal popularity, named tricks come first. The Go Juggle account owns the Juggling basics list and its four published starters, Cascade, Columns, Reverse Cascade and Fountain. The Library of Juggling account owns its list. Its tricks are community tricks, published in place with their IDs, so the list and the catalog share one Box rather than each having their own; their source links still credit the Library of Juggling. Juggling Records and the generated catalog reuse them before creating anything.

### 10. Existing data

Only a handful of tricks are user-created in production, so the migration adds the columns, backfills the library, and publishes nothing by itself. Existing user-forked tricks stay private. Their owners, and the project owner for their own large library, switch to the community versions with the "Use community version" action when they want to.

### Other issues

- #152: keep the hybrid-grain log columns. #142-style integrations, and a future video tracker, would bring many observations. Close as a decision.
- #290: separate small change on `siteswaps`, now unblocked by #291. Not part of this PR.

## The user's view

**A beginner who has never juggled and does not know siteswap.** They should never meet the words fork, visibility, publish or siteswap on the way to their first log. The empty library offers "Start with the basics" (one click adds the flagged list's tricks to the library: 3 ball cascade, fountain, columns and so on, each with an animation and a plain description), then "Import your records", then "Browse the catalog" (the Community tab). It previews a few community tricks that can be opened directly. The catalog sorts by popularity and can be filtered by number of props and difficulty, so thousands of obscure siteswaps are not the first thing they see. Logging a community trick needs no copy.

**A juggler with records elsewhere.** An import matches names and siteswaps against the community set first, so "Cascade" joins the shared trick and does not create another. Import is the largest duplicate source today. Pasting patterns into a list uses the same community-first lookup. Match on canonical siteswap, using a supplied name to disambiguate. Use a community trick automatically when the name matches uniquely or when an unnamed line has exactly one community match. Otherwise fall back to the personal match or creation rules. Reusing a community trick keeps its existing name, and the paste preview shows that name. Existing list entries keep their positions. A practice-record import saves videos for a community trick as URLs in the importer’s private note.

**An advanced juggler inventing patterns.** A new trick is private by default and takes one field. Typing a name or siteswap that already exists in the catalog says so and offers to use it. Publishing sits in the more-actions menu as an optional, later step.

**A visitor, with or without an account.** A shared link shows the trick and its animation. Guests (ADR 0004) can log on community tricks and keep their library entries when they sign up.

**The author of a public trick** sees "Community" and their credit, and does not lose their own logs and notes.

The trick screen uses "Community", "Only you", and "Copy to my library".

## Edge cases and hazards

- **Deleting an author's account must not delete community tricks.** `created_by` and `updated_by` on tricks, and `created_by` on links, references and tags, all cascade on user delete. Publishing therefore repoints those to the community account, and credit lives in `published_by` (`SET NULL`). This needs its own test.
- **Two entries named "Cascade"** (a private one and the community one): the globe tells them apart, and the create form nudges before the second one exists.
- **A merge conflicts with a user's own data** (notes on both, goals on both). The existing per-user rules apply: notes are joined, equal goals become one, and the target's rating wins unless it has none.
- **Links on public tricks** are user-supplied URLs: render with `rel="nofollow noopener"`.
- **Spam and abuse**: the publishing limit in section 5 and the feedback entry on every trick. Authors cannot edit a trick after publishing it, so the exposure is the moment of creation, and a junk entry with no users sorts to the bottom of the catalog.
- **Pickers and search scale**: library first, with a bounded set of popular community suggestions and paginated catalog search. Catalog results are kept in memory.

## Considered and dropped

- **Keeping the author as owner of a public trick.** It avoids the ownership transfer, but community content would then depend on one person's account and edits, and the delete-cascade hazard remains.
- **A structured suggestions table and queue** (five kinds, payloads, accept and reject). One moderator can apply a free-text message by hand; the feedback entry is enough to start.
- **A new `variant_of` reference kind.** `variation` already exists.
- **Showing popularity numbers.** Counts are used to sort only, which avoids any question of identifying users.

## Deferred

- Personalized onboarding can later ask what the juggler wants to learn and how many props they already juggle, then suggest tricks from the catalog.

- Standalone moderator retirement and moderator editing of community links, references, and animations. Admins can edit the trick metadata and merge duplicates.

- Structured suggestions and a moderation queue, revision history with diffs, a moderator role beyond admin, aliases for names, a "trending" sort, a prop switch on logs, per-prop goals and records.

## Consequences

- One duplicate-free shared catalog, with every user's data still private to them.
- A moderation surface that depends on the owner, kept small by feedback and in-place edits.
- `Merge` gains one new capability (target not owned), which is the riskiest code in this change and needs the most tests.
- Existing owner-only assumptions in link, reference and tag writes must be audited for the community owner.
