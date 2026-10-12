#!/usr/bin/env bash
# Triage table for the open dependency PRs: CI conclusion plus the job and
# step that failed. `gh pr checks` needs a token scope the local one does not
# have (it 403s on statusCheckRollup), so this joins `gh pr list` against
# `gh run list` instead.
set -euo pipefail

prs=$(gh pr list --label dependencies --state open --limit 100 \
  --json number,title,headRefName)
runs=$(gh run list --workflow CI --limit 200 \
  --json headBranch,conclusion,status,databaseId)

# Newest CI run per branch wins; `gh run list` is already newest-first.
rows=$(jq -rn --argjson prs "$prs" --argjson runs "$runs" '
  ($runs | reverse | map({key: .headBranch, value: .}) | from_entries) as $byBranch
  | $prs[]
  | . + {run: ($byBranch[.headRefName] // {})}
  # gh reports a running job as conclusion "" (not null), which `//` would
  # happily pass through as the state.
  | . + {state: ((.run.conclusion | select(. != null and . != "")) //
                 .run.status // "no-run")}
  | [.number, .state, (.run.databaseId // ""), .title] | @tsv')

printf '%s\n' "$rows" | while IFS=$'\t' read -r num state run title; do
  printf '#%-4s %-10s %s\n' "$num" "$state" "$title"
  [ "$state" = failure ] || continue
  gh run view "$run" --json jobs -q '
    .jobs[] | select(.conclusion=="failure")
    | "       job \(.name): " + ([.steps[] | select(.conclusion=="failure") | .name] | join(", "))'
done
