package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

const mod = "example.com/m/"

func mustParse(t *testing.T, s string) profile {
	t.Helper()
	p := must.OK(parseProfile(strings.NewReader(s)))(t)
	return p
}

func TestParseProfile(t *testing.T) {
	p := mustParse(t, `mode: atomic
example.com/m/a.go:1.1,3.2 4 1
example.com/m/a.go:4.1,6.2 2 0
example.com/m/a.go:4.1,6.2 2 5
example.com/m/b.go:1.1,2.2 3 0
`)
	// a.go's second block is listed twice, run in one listing: covered once.
	got := p[mod+"a.go"]
	assert.Equal(t, (fileCoverage{Statements: 6, Covered: 6}), got)
	got = p[mod+"b.go"]
	assert.Equal(t, (fileCoverage{Statements: 3}), got)
	got = p.Total()
	assert.Equal(t, (fileCoverage{Statements: 9, Covered: 6}), got)
}

func TestParseProfileRejectsGarbage(t *testing.T) {
	for _, in := range []string{"not a profile\n", "a.go:1.1,2.2 x 1\n", "a.go:1.1,2.2 1 y\n"} {
		_, err := parseProfile(strings.NewReader(in))
		assert.Error(t, err, "parseProfile(%q) succeeded", in)
	}
}

func TestPercentWithoutStatements(t *testing.T) {
	got := (fileCoverage{}).Percent()
	assert.InDelta(t, 0, got, 1e-9)
}

func TestMarkdownReportWithoutBase(t *testing.T) {
	head := profile{mod + "a.go": {Statements: 4, Covered: 3}}
	got := markdownReport("pkg/x", head, nil, mod)
	for _, want := range []string{"### Coverage of `pkg/x`: 75.0%", "No coverage of `main` recorded yet"} {
		assert.Contains(t, got, want)
	}
}

func TestMarkdownReportAgainstBase(t *testing.T) {
	base := profile{
		mod + "same.go":    {Statements: 10, Covered: 5},
		mod + "better.go":  {Statements: 10, Covered: 5},
		mod + "removed.go": {Statements: 10, Covered: 10},
	}
	head := profile{
		mod + "same.go":   {Statements: 20, Covered: 10}, // grew, same share: not listed
		mod + "better.go": {Statements: 10, Covered: 8},
		mod + "new.go":    {Statements: 10, Covered: 1},
	}
	got := markdownReport("pkg/x", head, base, mod)
	for _, want := range []string{
		"### Coverage of `pkg/x`: 47.5%",
		"🔻 -19.2 percentage points against `main` (66.7%).",
		"3 files with changed coverage",
		"| `better.go` | 50.0% | 80.0% | +30.0 |",
		"| `new.go` | – | 10.0% | new |",
		"| `removed.go` | 100.0% | – | removed |",
	} {
		assert.Contains(t, got, want)
	}
	assert.NotContains(t, got, "same.go")
}

func TestMarkdownReportUnchanged(t *testing.T) {
	p := profile{mod + "a.go": {Statements: 4, Covered: 3}}
	got := markdownReport("pkg/x", p, p, mod)
	assert.Contains(t, got, "Unchanged against `main` (75.0%).")
	assert.NotContains(t, got, "<details")
}

func TestBadge(t *testing.T) {
	svg := badgeSVG(84.56)
	for _, want := range []string{`aria-label="coverage: 84.6%"`, `fill="#97ca00"`} {
		assert.Contains(t, svg, want)
	}
	got := badgeColor(42)
	assert.Equal(t, "#e05d44", got)
}
