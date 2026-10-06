package main

import (
	"bufio"
	"fmt"
	"io"
	"sort"
	"strconv"
	"strings"
)

// fileCoverage counts one source file's statements and how many of them ran.
type fileCoverage struct {
	Statements int
	Covered    int
}

// Percent is the share of statements covered, 0 for a file without any.
func (c fileCoverage) Percent() float64 {
	if c.Statements == 0 {
		return 0
	}
	return 100 * float64(c.Covered) / float64(c.Statements)
}

// profile is a coverage profile summed up per file, keyed by import path
// ("github.com/owner/repo/pkg/x/file.go").
type profile map[string]fileCoverage

// Total sums every file's statements.
func (p profile) Total() fileCoverage {
	var t fileCoverage
	for _, c := range p {
		t.Statements += c.Statements
		t.Covered += c.Covered
	}
	return t
}

// Files lists the profile's files in order.
func (p profile) Files() []string {
	files := make([]string, 0, len(p))
	for f := range p {
		files = append(files, f)
	}
	sort.Strings(files)
	return files
}

// parseProfile reads a `go test -coverprofile` file. A block listed more
// than once (as when several test binaries cover the same package) counts
// once, as covered if any listing ran it, the way `go tool cover` merges
// them.
func parseProfile(r io.Reader) (profile, error) {
	type block struct {
		statements int
		covered    bool
	}
	blocks := map[string]block{}
	sc := bufio.NewScanner(r)
	line := 0
	for sc.Scan() {
		line++
		text := strings.TrimSpace(sc.Text())
		if text == "" || strings.HasPrefix(text, "mode:") {
			continue
		}
		// file.go:12.34,15.2 3 1  (position range, statements, count)
		fields := strings.Fields(text)
		if len(fields) != 3 || !strings.Contains(fields[0], ":") {
			return nil, fmt.Errorf("line %d: not a coverage block: %q", line, text)
		}
		statements, err := strconv.Atoi(fields[1])
		if err != nil {
			return nil, fmt.Errorf("line %d: statement count: %w", line, err)
		}
		count, err := strconv.Atoi(fields[2])
		if err != nil {
			return nil, fmt.Errorf("line %d: run count: %w", line, err)
		}
		b := blocks[fields[0]]
		b.statements = statements
		b.covered = b.covered || count > 0
		blocks[fields[0]] = b
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}

	p := profile{}
	for pos, b := range blocks {
		file := pos[:strings.LastIndex(pos, ":")]
		c := p[file]
		c.Statements += b.statements
		if b.covered {
			c.Covered += b.statements
		}
		p[file] = c
	}
	return p, nil
}
