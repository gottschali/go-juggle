package main

import (
	"fmt"
	"sort"
	"strings"
)

// pct formats a coverage percentage the way the report shows it.
func pct(v float64) string { return fmt.Sprintf("%.1f%%", v) }

// change formats a difference in percentage points, "" when it rounds to 0.
func change(d float64) string {
	s := fmt.Sprintf("%+.1f", d)
	if s == "+0.0" || s == "-0.0" {
		return ""
	}
	return s
}

// fileChange is one row of the report's table: a file whose coverage moved,
// or that is new or gone. A nil side means the file isn't in that profile.
type fileChange struct {
	File       string
	Base, Head *fileCoverage
}

// changedFiles lists the files whose shown coverage differs between base
// and head, in path order.
func changedFiles(base, head profile) []fileChange {
	files := head.Files()
	for _, f := range base.Files() {
		if _, ok := head[f]; !ok {
			files = append(files, f)
		}
	}
	sort.Strings(files)

	var out []fileChange
	for _, f := range files {
		b, inBase := base[f]
		h, inHead := head[f]
		switch {
		case inBase && inHead:
			if pct(b.Percent()) != pct(h.Percent()) {
				out = append(out, fileChange{File: f, Base: &b, Head: &h})
			}
		case inBase:
			out = append(out, fileChange{File: f, Base: &b})
		default:
			out = append(out, fileChange{File: f, Head: &h})
		}
	}
	return out
}

// markdownReport renders the pull request comment: head's total coverage,
// how it moved against base (nil when base has none recorded), and the
// files that changed. trim is cut off the front of file paths (the module
// path, so they read as repo paths).
func markdownReport(title string, head, base profile, trim string) string {
	var b strings.Builder
	total := head.Total().Percent()
	fmt.Fprintf(&b, "### Coverage of `%s`: %s\n\n", title, pct(total))

	if base == nil {
		b.WriteString("No coverage of `main` recorded yet to compare against.\n")
		return b.String()
	}
	baseTotal := base.Total().Percent()
	if d := change(total - baseTotal); d == "" {
		fmt.Fprintf(&b, "Unchanged against `main` (%s).\n", pct(baseTotal))
	} else {
		arrow := "🔺"
		if total < baseTotal {
			arrow = "🔻"
		}
		fmt.Fprintf(&b, "%s %s percentage points against `main` (%s).\n", arrow, d, pct(baseTotal))
	}

	rows := changedFiles(base, head)
	if len(rows) == 0 {
		return b.String()
	}
	noun := "files"
	if len(rows) == 1 {
		noun = "file"
	}
	fmt.Fprintf(&b, "\n<details open>\n<summary>%d %s with changed coverage</summary>\n\n", len(rows), noun)
	b.WriteString("| File | `main` | This PR | Change |\n| --- | ---: | ---: | ---: |\n")
	for _, r := range rows {
		baseCol, headCol, delta := "–", "–", "new"
		if r.Base != nil {
			baseCol = pct(r.Base.Percent())
			delta = "removed"
		}
		if r.Head != nil {
			headCol = pct(r.Head.Percent())
		}
		if r.Base != nil && r.Head != nil {
			delta = change(r.Head.Percent() - r.Base.Percent())
		}
		fmt.Fprintf(&b, "| `%s` | %s | %s | %s |\n", strings.TrimPrefix(r.File, trim), baseCol, headCol, delta)
	}
	b.WriteString("\n</details>\n")
	return b.String()
}
