#!/bin/sh
# Prints a hash of everything the wasm module is built from: the non-test Go
# files of every package of this module it imports (asked of the Go
# toolchain, so a new import is picked up without editing a list), go.mod and
# go.sum for the others, and the TinyGo pin and build flags. CI's wasm cache
# is keyed on it (.github/actions/wasm).
set -eu
cd "$(dirname "$0")/.."
dirs=$(GOOS=js GOARCH=wasm go list -deps -tags tinygo \
  -f '{{if .Module}}{{if .Module.Main}}{{.Dir}}{{end}}{{end}}' ./cmd/wasm-siteswap)
{
  for d in $dirs; do
    find "$d" -maxdepth 1 -type f ! -name '*_test.go' \( -name '*.go' -o -name '*.peg' \)
  done
  echo go.mod go.sum scripts/tinygo.sh scripts/build-wasm.sh | tr ' ' '\n'
} | sed "s|^$PWD/||" | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-40
