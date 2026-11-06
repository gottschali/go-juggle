#!/bin/sh
# Runs the TinyGo this repo builds the wasm module with, installing it first if
# the machine has no such version. The Makefile, CI and the Dockerfile all come
# through here, so this is the one place the version is written down.
#
# To upgrade: change VERSION and the checksums, from
#   gh api repos/tinygo-org/tinygo/releases/tags/v$VERSION --jq '.assets[] | .name + " " + .digest'
# TinyGo supports a range of Go versions (0.44 takes Go 1.25 to 1.27), so a Go
# upgrade past the end of that range needs a TinyGo upgrade with it.
set -eu

VERSION=0.44.0

case "$(uname -s)-$(uname -m)" in
Linux-x86_64)
	platform=linux-amd64
	sha256=ed0f45543a49ff2a99120a5a1b8814a0750e1fda1a66f8e2a0a172576134aaf9
	;;
Linux-aarch64)
	platform=linux-arm64
	sha256=48cece9e1e886a176caad0918182d90f8348ad3084774e6239f42e5e11e40990
	;;
Darwin-arm64)
	platform=darwin-arm64
	sha256=696a37db149c2c37ed0da96cc1f2cca2630fca0c4dd19823a2a481c9b4a6a748
	;;
Darwin-x86_64)
	platform=darwin-amd64
	sha256=405b8241e20825cd3e7267706eb27c4f40fe372f3548a4d7f80ef2eb640957a7
	;;
*)
	echo "tinygo.sh: no TinyGo $VERSION download for $(uname -s) $(uname -m); install it yourself" >&2
	exit 1
	;;
esac

if command -v tinygo >/dev/null 2>&1 && tinygo version | grep -q "version $VERSION "; then
	exec tinygo "$@"
fi

# Beside TinyGo's own build cache (~/.cache/tinygo), not in it, and shared by
# every worktree of the clone.
dist="${XDG_CACHE_HOME:-$HOME/.cache}/tinygo-dist"
root="$dist/$VERSION"

if [ ! -x "$root/bin/tinygo" ]; then
	echo "Installing TinyGo $VERSION into $root" >&2
	mkdir -p "$dist"
	# On the same disk as the destination, so the final mv is atomic and a
	# download interrupted half way never looks installed.
	tmp="$dist/.tmp.$$"
	trap 'rm -rf "$tmp"' EXIT
	mkdir "$tmp"
	tarball="$tmp/tinygo.tar.gz"
	curl -fsSL -o "$tarball" \
		"https://github.com/tinygo-org/tinygo/releases/download/v$VERSION/tinygo$VERSION.$platform.tar.gz"
	if command -v sha256sum >/dev/null 2>&1; then
		echo "$sha256  $tarball" | sha256sum -c - >/dev/null
	else
		echo "$sha256  $tarball" | shasum -a 256 -c - >/dev/null
	fi
	# The SDKs and register maps for microcontrollers are 1 GB of the 1.3 GB.
	tar -xzf "$tarball" -C "$tmp" \
		--exclude='tinygo/lib/nrfx' \
		--exclude='tinygo/lib/mingw-w64' \
		--exclude='tinygo/lib/macos-minimal-sdk' \
		--exclude='tinygo/lib/cmsis' \
		--exclude='tinygo/lib/cmsis-svd' \
		--exclude='tinygo/lib/stm32-svd' \
		--exclude='tinygo/src/device/stm32' \
		--exclude='tinygo/src/device/nrf' \
		--exclude='tinygo/src/device/sam' \
		--exclude='tinygo/src/device/nxp' \
		--exclude='tinygo/src/device/avr' \
		--exclude='tinygo/src/device/esp' \
		--exclude='tinygo/src/device/rp' \
		--exclude='tinygo/src/device/sifive' \
		--exclude='tinygo/src/device/kendryte' \
		--exclude='tinygo/src/device/renesas' \
		--exclude='tinygo/src/device/py32'
	mv "$tmp/tinygo" "$root"
	# exec below would skip the trap
	rm -rf "$tmp"
	trap - EXIT
fi

TINYGOROOT="$root" exec "$root/bin/tinygo" "$@"
