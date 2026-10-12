#!/usr/bin/env bash
# Print just the failing step's output for a PR's latest CI run.
#
# `gh run view --log-failed` dumps whole jobs here (the log carries no step
# column - every row says UNKNOWN STEP) and buries the real error under
# hundreds of cache-restore `tar: ... File exists` warnings. This splits each
# failing job's log on the `##[group]Run <cmd>` markers and prints a window
# around the first real error in each failing section.
#
# Usage: ci-log.sh <pr-number> [context-lines]
set -euo pipefail

pr=${1:?usage: ci-log.sh <pr-number> [context-lines]}
ctx=${2:-30}

branch=$(gh pr view "$pr" --json headRefName -q .headRefName)
run=$(gh run list --workflow CI --branch "$branch" --limit 1 \
  --json databaseId -q '.[0].databaseId')
echo "PR #$pr  branch $branch  run $run"

jobs=$(gh run view "$run" --json jobs \
  -q '.jobs[] | select(.conclusion=="failure") | .name')
[ -n "$jobs" ] || { echo "no failing jobs"; exit 0; }

log=$(gh run view "$run" --log 2>/dev/null)

for job in $jobs; do
  echo
  echo "======== job: $job ========"
  printf '%s\n' "$log" \
    | awk -F'\t' -v j="$job" '$1==j' \
    | sed -E 's/^[^\t]*\t[^\t]*\t//; s/^[0-9]{4}-[0-9T:.Z-]+ //' \
    | sed -E 's/\x1b\[[0-9;]*[mK]//g' \
    | awk -v ctx="$ctx" '
        function flush() {
          if (first > 0 && hdr != "") {
            print hdr
            lo = first - 8; if (lo < 1) lo = 1
            hi = first + ctx; if (hi > nl) hi = nl
            for (i = lo; i <= hi; i++)
              if (buf[i] !~ /^[[:space:]]*$/) print "  " buf[i]
            print ""
          }
          nl = 0; first = 0
        }
        /^##\[group\]Run / { flush(); hdr = $0; next }
        # The runners post-job block is never the failure.
        /^Post job cleanup\./ { flush(); hdr = ""; next }
        {
          if ($0 ~ /tar: .*(File exists|Cannot open)/) next          # cache noise
          if (first == 0 && ($0 ~ /^##\[error\]/ || $0 ~ /error TS[0-9]+/ ||
              $0 ~ /\.go:[0-9]+:[0-9]+:/ || $0 ~ /(^|[ :])(FAIL|Error:)/ ||
              $0 ~ /is out of date/)) first = nl + 1
          buf[++nl] = $0
        }
        END { flush() }'
done
