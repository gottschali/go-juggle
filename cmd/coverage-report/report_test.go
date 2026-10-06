package main

import (
	"strings"
	"testing"
)

const mod = "example.com/m/"

func mustParse(t *testing.T, s string) profile {
	t.Helper()
	p, err := parseProfile(strings.NewReader(s))
	if err != nil {
		t.Fatal(err)
	}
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
	if got := p[mod+"a.go"]; got != (fileCoverage{Statements: 6, Covered: 6}) {
		t.Errorf("a.go = %+v", got)
	}
	if got := p[mod+"b.go"]; got != (fileCoverage{Statements: 3}) {
		t.Errorf("b.go = %+v", got)
	}
	if got := p.Total(); got != (fileCoverage{Statements: 9, Covered: 6}) {
		t.Errorf("total = %+v", got)
	}
}

func TestParseProfileRejectsGarbage(t *testing.T) {
	for _, in := range []string{"not a profile\n", "a.go:1.1,2.2 x 1\n", "a.go:1.1,2.2 1 y\n"} {
		if _, err := parseProfile(strings.NewReader(in)); err == nil {
			t.Errorf("parseProfile(%q) succeeded", in)
		}
	}
}

func TestPercentWithoutStatements(t *testing.T) {
	if got := (fileCoverage{}).Percent(); got != 0 {
		t.Errorf("Percent() = %v, want 0", got)
	}
}

func TestMarkdownReportWithoutBase(t *testing.T) {
	head := profile{mod + "a.go": {Statements: 4, Covered: 3}}
	got := markdownReport("pkg/x", head, nil, mod)
	for _, want := range []string{"### Coverage of `pkg/x`: 75.0%", "No coverage of `main` recorded yet"} {
		if !strings.Contains(got, want) {
			t.Errorf("report lacks %q:\n%s", want, got)
		}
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
		if !strings.Contains(got, want) {
			t.Errorf("report lacks %q:\n%s", want, got)
		}
	}
	if strings.Contains(got, "same.go") {
		t.Errorf("report lists a file whose coverage didn't change:\n%s", got)
	}
}

func TestMarkdownReportUnchanged(t *testing.T) {
	p := profile{mod + "a.go": {Statements: 4, Covered: 3}}
	got := markdownReport("pkg/x", p, p, mod)
	if !strings.Contains(got, "Unchanged against `main` (75.0%).") || strings.Contains(got, "<details") {
		t.Errorf("unexpected report:\n%s", got)
	}
}

func TestBadge(t *testing.T) {
	svg := badgeSVG(84.56)
	for _, want := range []string{`aria-label="coverage: 84.6%"`, `fill="#97ca00"`} {
		if !strings.Contains(svg, want) {
			t.Errorf("badge lacks %q:\n%s", want, svg)
		}
	}
	if got := badgeColor(42); got != "#e05d44" {
		t.Errorf("badgeColor(42) = %s", got)
	}
}
