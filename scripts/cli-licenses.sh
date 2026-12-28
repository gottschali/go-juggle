#!/bin/sh
# Writes the licenses of the Go modules linked into siteswap-cli, and of Go
# itself, into the given file. .goreleaser.yaml puts it in every archive, since
# they ask for their text to come with a binary. Fails on a module without one.
set -eu
out=${1:?usage: scripts/cli-licenses.sh <output file>}
cd "$(dirname "$0")/.."

# The modules differ by system: cobra needs one more on Windows.
modules=$(for os in linux darwin windows; do
	CGO_ENABLED=0 GOOS=$os go list -deps \
		-f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}} {{.Dir}}{{end}}{{end}}' \
		./cmd/siteswap-cli || echo failed
done | sort -u)
case $modules in *failed*) exit 1 ;; esac

{
	echo "siteswap-cli contains the following software, under these licenses."
	{
		echo "Go $(go env GOVERSION) $(go env GOROOT)"
		echo "$modules"
	} | while read -r path version dir; do
		files=$(find "$dir" -maxdepth 1 -type f \( -iname 'licen[cs]e*' -o -iname 'copying*' \
			-o -iname 'notice*' -o -iname 'patents*' \) | sort)
		if ! echo "$files" | grep -qiE '/(licen[cs]e|copying)[^/]*$'; then
			echo "$path has no license file in $dir" >&2
			exit 1
		fi
		printf '\n%s\n%s %s\n' "$(printf '=%.0s' $(seq 80))" "$path" "$version"
		echo "$files" | while read -r file; do
			printf '\n'
			cat "$file"
		done
	done
} >"$out"
