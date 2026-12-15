#!/bin/sh
# Builds the siteswap wasm module with TinyGo into the given directory
# (`make wasm` passes apps/web/public/wasm). Kept out of the Makefile so
# CI's wasm cache can key on these flags without keying on the whole
# Makefile: scripts/wasm-key.sh hashes this file.
#
# TinyGo's stacks do not grow, and the searches recurse as deep as a pattern
# is long, so 512KB is enough for the longest pattern the prime search can be
# asked for.
set -eu
out=${1:?usage: scripts/build-wasm.sh <output dir>}
cd "$(dirname "$0")/.."
mkdir -p "$out"
scripts/tinygo.sh build -target=wasm -no-debug -opt=2 -stack-size=512KB -o "$out/siteswap.wasm" ./cmd/wasm-siteswap
cp -f "$(scripts/tinygo.sh env TINYGOROOT)/targets/wasm_exec.js" "$out/wasm_exec.js"
chmod u+w "$out/wasm_exec.js"
