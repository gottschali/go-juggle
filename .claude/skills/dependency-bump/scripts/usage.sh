#!/usr/bin/env bash
# Where a dependency reaches our code, and which changelog identifiers we
# actually touch.
#
# Usage: usage.sh <package-or-module> [identifier ...]
#   usage.sh ky prefixUrl beforeError searchParams
#   usage.sh github.com/danielgtaylor/huma/v2 Register Resolver
#
# With no identifiers it just lists the import sites - run that first to see
# how large the contact surface is, then pass the names the changelog's
# breaking-change entries mention.
set -euo pipefail

pkg=${1:?usage: usage.sh <package-or-module> [identifier ...]}
shift || true

# Generated and vendored trees would drown the real call sites.
excludes=(--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=gen
          --exclude-dir=.claude
          --exclude-dir=dist --exclude-dir=static --exclude-dir=test-results
          --exclude=pnpm-lock.yaml --exclude=go.sum --exclude=schema.ts
          --exclude=grammar.peg.go)

echo "==== import sites of $pkg"
if [[ $pkg == *.*/* ]]; then                      # looks like a Go module path
  grep -rn --include='*.go' "\"$pkg" . "${excludes[@]}" || echo "(none)"
else
  grep -rnE "from '($pkg)(/[^']*)?'|require\('$pkg'\)|import '($pkg)'" \
    --include='*.ts' --include='*.tsx' . "${excludes[@]}" || echo "(none)"
  echo "---- declared in"
  grep -rn "\"$pkg\":" --include=package.json . "${excludes[@]}" || true
fi

for id in "$@"; do
  echo
  echo "==== $id"
  grep -rnw "$id" . "${excludes[@]}" \
    --include='*.go' --include='*.ts' --include='*.tsx' --include='*.css' \
    || echo "(not used)"
done
