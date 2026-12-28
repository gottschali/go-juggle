// Package buildinfo says which version of the module a binary was built from.
package buildinfo

import "runtime/debug"

// Version is the module version Go stamps into the binary: the tag of a
// release or of `go install ...@v1.2.3`, a pseudo-version for any other
// commit, and "dev" where there is none (`go run`, a build without .git).
func Version() string {
	if bi, ok := debug.ReadBuildInfo(); ok && bi.Main.Version != "" && bi.Main.Version != "(devel)" {
		return bi.Main.Version
	}
	return "dev"
}
