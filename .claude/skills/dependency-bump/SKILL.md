---
name: dependency-bump
description: Review, fix and land a dependabot dependency PR - read the upstream changelog for every version the bump crosses, check which entries touch this codebase, fix what breaks, and drive CI to green. Use for any PR labelled `dependencies`, for "the bump PRs are red", or before merging a major-version bump.
---

# Handle a dependency bump PR

One PR at a time. The deliverable is either a merged PR or a written reason
not to merge, plus (when code had to change) a commit on the dependabot
branch that says which changelog entry forced it.

CI is the source of truth, but local checks now reproduce most of it: Node
22.23.3 (`~/.local/lib/node-v22.23.3-linux-x64`, matching CI's `NODE_VERSION:
'22'`), pnpm 9 via corepack, Go 1.26. RAM is 2 GB and disk is tight, so the
Docker build and a heavy Playwright run still belong to CI.

The agent harness runs non-interactive shells, which read neither `.profile`
nor `.bashrc`, so `node`, `pnpm` and `golangci-lint` are invisible until you
put them on PATH. Start any session that runs tooling with:

```sh
export PATH="$HOME/.local/bin:$HOME/go/bin:$PATH"
```

Without it you get the apt Node 20 and `pnpm: command not found`.

## 1. Triage

```sh
.claude/skills/dependency-bump/scripts/ci-status.sh
```

Lists every open PR labelled `dependencies` with its CI conclusion and, for
the failures, the job and step that failed. Do not reach for `gh pr checks`:
the local token cannot read `statusCheckRollup` and it 403s. The script joins
`gh pr list` against `gh run list` instead.

Take the green ones first - they are usually a read of the changelog and a
merge. Handle the red ones one at a time.

## 2. Read what actually changed

```sh
gh pr diff <pr> --name-only      # which manifests and lockfiles move
gh pr diff <pr> | head -60       # the version deltas
```

Classify the jump: patch, minor or major, and for a group PR, note every
member that crosses a major. The majors are where the work is.

## 3. Fetch the changelog

```sh
.claude/skills/dependency-bump/scripts/changelog.sh <pr>
```

Prints the upstream release notes for every version the bump crosses, oldest
first, for each dependency in the PR (group PRs included). Read the whole
range, not just the target version: a 1.14 -> 2.1 bump carries the 2.0.0
breaking list, and that is exactly the part dependabot truncates out of the
PR body.

What to pull out of the notes:

- Renamed or removed options, exports, types, config keys.
- Behaviour changes that still compile: different defaults, different error
  types, different merge or precedence rules, stricter parsing.
- Changed output of anything we generate from the dependency (huma changes
  the OpenAPI spec, which changes `apps/web/src/api/schema.ts`).
- New runtime floors ("requires Node.js 22") - check them against
  `GO_VERSION` / `NODE_VERSION` in `.github/workflows/ci.yml` and the
  `engines` fields, not against this machine.

Projects with no GitHub releases (node-web-audio-api, DefinitelyTyped) fall
back to commit subjects or nothing; for those, read the repo's CHANGELOG.md
or the compare view by hand before trusting a major.

## 4. Check what touches our code

For each breaking or behavioural entry, take the identifiers it names and
look for them:

```sh
.claude/skills/dependency-bump/scripts/usage.sh ky prefixUrl beforeError searchParams
.claude/skills/dependency-bump/scripts/usage.sh github.com/danielgtaylor/huma/v2 Resolver
```

With no identifiers it lists the import sites, which tells you how big the
contact surface is before you start. It skips `node_modules`, `static`,
`internal/db/gen`, `schema.ts` and the lockfiles.

Write the result as a table in the PR comment (step 8), one row per
changelog entry: entry, identifier, sites found, verdict. Verdicts worth
distinguishing, because they need different work:

- **Compile break** - the typechecker or `go build` finds it. Cheapest case.
- **Silent behaviour change** - compiles, passes typecheck, wrong at runtime.
  This is the whole reason for reading the changelog; nothing else catches
  it. Example: ky 2.0 makes `.json()` throw on a 204 instead of returning an
  empty string, so every `.json()` call on an endpoint that can answer 204
  changes meaning.
- **Generated-artifact drift** - the dependency changes something we
  generate and commit, so the fix is to regenerate, review the diff for
  whether the new output is acceptable, and commit it.
- **No contact** - say so explicitly; that is the evidence for merging.

## 5. Verify locally, as far as this box allows

Go bumps - all of this works and is fast:

```sh
go build ./... && GOOS=js GOARCH=wasm go build ./cmd/wasm-siteswap
go test ./...
golangci-lint run ./...
make ts-types                        # after any huma/API-shape bump; commit the diff
```

TypeScript bumps - a changed lockfile means a real install:

```sh
pnpm install --frozen-lockfile       # drop --frozen-lockfile only if the PR's lockfile is stale
pnpm -r run typecheck                # the cheap check, and the one that catches renamed options
pnpm -r run test
```

Watch free disk (`df -h /`): an install plus a Playwright download can still
fill it. `go clean -cache` reclaims a few GB when it does.

Not practical locally: the Docker build. E2E works but is heavy; `make e2e`
boots both servers itself. `.claude/skills/serve` runs the built app when a
bump needs eyeballing in a browser.

## 6. Fix on the dependabot branch

```sh
git fetch origin <head-ref> && git worktree add .claude/worktrees/bump-<pr> <head-ref>
```

Work there, per AGENTS.md. Commit with a conventional-commit message that
names the changelog entry, so the next reader knows the edit was forced:

```
fix(api): rename ky's prefixUrl option to prefix

ky 2.0.0 renamed prefixUrl to prefix (sindresorhus/ky#606).
```

Pushing to a dependabot branch is fine and expected, but dependabot stops
rebasing a branch once someone else pushes to it. If the branch is stale,
comment `@dependabot rebase` **before** you start, not after.

## 7. Drive CI to green

```sh
.claude/skills/dependency-bump/scripts/ci-log.sh <pr>      # the failing step only
```

`gh run view --log-failed` is unusable here: the log has no step column
(every row says `UNKNOWN STEP`) and the real error sits under hundreds of
cache-restore `tar: ... File exists` warnings, which are noise, not a
failure. The script splits each failing job on its `##[group]Run` markers
and prints a window around the first real error.

If a push produces **no run at all** - the triage still shows the previous
run, and `gh api "repos/{owner}/{repo}/actions/runs?head_sha=<sha>"` returns
`total_count: 0` - the PR is conflicted. GitHub runs `pull_request`
workflows against the merge ref, and a conflicted PR has none, so CI is
silently skipped rather than failed:

```sh
gh pr view <pr> --json mergeable,mergeStateStatus   # CONFLICTING / DIRTY
```

Merging another npm PR into `main` conflicts every other open npm PR on
`pnpm-lock.yaml`, so this happens in batches. Resolve by taking main's
lockfile and letting pnpm rebuild it from the merged manifests, which is
also the only resolution that produces a coherent lockfile:

```sh
git merge origin/main
git checkout origin/main -- pnpm-lock.yaml
pnpm install          # re-applies this PR's package.json changes
git add pnpm-lock.yaml && git commit --no-edit
```

## 8. Record and land

Comment the audit on the PR so the reasoning outlives the session:

```sh
gh pr comment <pr> --body-file /tmp/audit.md
```

The comment is the changelog table from step 4, the verdict, and what was
changed. Then merge when green, or, if the bump should not land, say why and
use `@dependabot ignore this major version` (holds the major) or close the
PR (dependabot reopens on the next release).

## Failure classes seen on this repo

The four red PRs as of 2026-10-12, as worked examples:

| PR | Bump | Failure | Class |
| --- | --- | --- | --- |
| #176 | ky 1.14.3 -> 2.1.0 | `Typecheck`: `prefixUrl` does not exist in type `Options` | compile break; also audit `.json()` on 204s, `searchParams` merging and the hook signatures from the same release |
| #169 | huma 2.34.1 -> 2.39.1 | `Check generated API types are up to date` | generated-artifact drift: the spec gained a `Cookie` schema. Run `make ts-types`, then decide whether a raw `http.Cookie` belongs in the public spec before committing it |
| #174 | dev-tooling group, 11 updates | `Unit test`: 4 failures in `packages/audio-tracker-core/src/replay.test.ts` | behaviour change inside a group; the tests pin current audio behaviour, so find the member that moved it (node-web-audio-api 1.0.9 -> 2.2.0 is the prime suspect, typescript 6 -> 7 and vitest 4 -> 5 are the other majors) |
| #175 | react + @types/react 19.2 -> 19.3 | `Run e2e tests`: every spec fails | app fails to boot rather than a per-test problem; reproduce locally and read one Playwright trace before touching anything |

## Rules

- Never re-baseline a failing test to make CI green. Tests that pin current
  behaviour (`replay.test.ts`) are the detector; if a bump moves their
  numbers, explain the new numbers or do not take the bump. `vitest -u` is
  not a fix.
- A green CI on a major is not sufficient evidence. Silent behaviour changes
  pass CI by definition, which is why step 3 and step 4 are not optional.
- Split a group PR's blame before editing anything in it. Bumping one member
  at a time locally is faster than reasoning about 11 changelogs at once,
  and if one member is the problem, the dependabot.yml group can exclude it.
- Visible UI changes still need user confirmation (AGENTS.md), including ones
  that arrive through a dependency.
- Stop and ask when a bump needs an opinionated change: an API redesign at
  our call sites, a dropped platform, or a new floor on the Go or Node
  version in CI.
- Confirm a push landed by comparing `gh pr view <pr> --json headRefOid`
  with the local SHA. `git push -q ... | tail -1 && echo pushed` prints
  "pushed" whether or not the push worked.
