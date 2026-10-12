#!/usr/bin/env bash
# Print the upstream release notes for every version a dependabot PR crosses.
#
# The PR body embeds release notes too, but dependabot truncates them - and on
# a multi-version jump it is the truncated part that holds the breaking
# changes and the migration guide. This reads the repo and the version range
# out of the body's "Bumps [pkg](repo-url) from X to Y" lines (one per
# dependency, so grouped PRs work too) and pulls the full notes.
#
# Usage: changelog.sh <pr-number>
set -euo pipefail

pr=${1:?usage: changelog.sh <pr-number>}
body=$(gh pr view "$pr" --json body -q .body)

# A single-dependency PR says "Bumps [pkg](url) from X to Y"; a grouped one
# lists every member in a markdown table instead. Normalise both to
# "<url> <from> <to>".
mapfile -t bumps < <(printf '%s\n' "$body" | {
  grep -oE 'Bumps \[?[^]]*\]?\(https://github\.com/[^)]+\) from [0-9][^ ]* to [0-9][^ )]*' \
    | sed -E 's/[.,]+$//; s#.*\((https://github\.com/[^)]+)\) from ([^ ]+) to (.*)#\1 \2 \3#' || true
} ; printf '%s\n' "$body" | {
  grep -oE '^\| \[[^]]+\]\((https?://github\.com/[^)]+)\) \| `[^`]+` \| `[^`]+` \|' \
    | sed -E 's#^\| \[[^]]+\]\(([^)]+)\) \| `([^`]+)` \| `([^`]+)` \|#\1 \2 \3#' || true
})

if [ ${#bumps[@]} -eq 0 ]; then
  echo "No 'Bumps ... from X to Y' line found; printing the PR body instead." >&2
  printf '%s\n' "$body"
  exit 0
fi

for bump in "${bumps[@]}"; do
  read -r url from to <<<"$bump"
  # Monorepo links carry a subpath (.../tree/HEAD/packages/vite); the owner
  # and repo are all the release API needs.
  repo=$(sed -E 's#.*github\.com/([^/)]+/[^/)]+).*#\1#; s#\.git$##' <<<"$url")
  echo "################ $repo  $from -> $to"

  tags=$(gh release list --repo "$repo" --limit 200 --json tagName \
    -q '.[].tagName' 2>/dev/null || true)

  if [ -z "$tags" ]; then
    echo "(no GitHub releases - showing commit subjects between the tags)"
    gh api "repos/$repo/compare/v$from...v$to" \
      -q '.commits[].commit.message | split("\n")[0]' 2>/dev/null ||
      echo "(compare failed: check tag naming, e.g. a Go module subdirectory prefix)"
    echo
    continue
  fi

  # Sort every tag's version together with the endpoints, then take what lies
  # after `from` and up to `to`. sort -V does the semver ordering; adding the
  # endpoints to the list is what makes the range exact without comparing
  # versions by hand.
  mapfile -t wanted < <(
    { printf '%s\t\n%s\t\n' "$from" "$to"
      # version <tab> tag, so the tag prefix (v, module path, ...) survives
      # sorting; prereleases are dropped, sort -V ranks them above the
      # release they precede.
      # Monorepo tags carry the package name (@vitejs/plugin-react@6.1.2), so
      # the prerelease filter has to look at the version field only.
      printf '%s\n' "$tags" | sed -E 's/^([^0-9]*)(.*)$/\2\t\1\2/' | grep -v '^[^	]*-'
    } | sort -V -u | awk -F'\t' -v f="$from" -v t="$to" '
        $1 == f && $2 == "" { seen = 1; next }       # lower endpoint
        $1 == t && $2 == "" { atEnd = 1; next }      # upper endpoint
        atEnd && $1 != t { exit }                    # past `to`
        $1 == f { next }                             # the version we already run
        seen && $2 != "" {
          # A monorepo tags every package it ships at once; keep one tag per
          # version, preferring the plain v<version> that names the package
          # the PR is about.
          if ($1 != cur) { flush(); cur = $1 }
          if (pick == "" || $2 == "v" $1 || $2 == $1) pick = $2
        }
        END { flush() }
        function flush() { if (pick != "") print pick; pick = "" }')

  if [ ${#wanted[@]} -eq 0 ]; then
    echo "(no release tags in that range - the project may not tag releases)"
    echo
    continue
  fi

  for tag in "${wanted[@]}"; do
    echo "---------------- $tag"
    gh release view "$tag" --repo "$repo" --json body -q .body 2>/dev/null | sed '/^$/d'
    echo
  done
done
