package main

import (
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

// worktreeSuffix names the databases of a linked git worktree; the primary
// checkout, and anywhere without git, use the plain names.
var worktreeSuffix = sync.OnceValue(func() string {
	out, err := exec.Command("git", "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir").Output()
	if err != nil {
		return ""
	}
	dirs := strings.Split(strings.TrimSpace(string(out)), "\n")
	if len(dirs) != 2 {
		return ""
	}
	return suffixFor(dirs[0], dirs[1])
})

var notIdentifier = regexp.MustCompile(`[^a-z0-9]+`)

// suffixFor takes a checkout's git directory and the repository's common one.
// They differ in a linked worktree, whose git directory's name is unique in
// the repository (unlike the worktree's own folder name).
func suffixFor(gitDir, commonDir string) string {
	if gitDir == commonDir {
		return ""
	}
	slug := strings.Trim(notIdentifier.ReplaceAllString(strings.ToLower(filepath.Base(gitDir)), "_"), "_")
	// Postgres cuts identifiers at 63 bytes; "juggle_test_" takes 12.
	if len(slug) > 51 {
		slug = slug[:51]
	}
	return "_" + slug
}
