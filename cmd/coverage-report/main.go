// Command coverage-report summarizes a `go test -coverprofile` file for CI:
// a Markdown report for the pull request (the total, and how it and each
// file moved against a base profile, normally main's), a badge SVG, and a
// minimum the total must reach.
//
//	coverage-report -profile cover.out -base main.out -markdown coverage.md -badge coverage.svg -min 80
//
// It prints the total coverage either way.
package main

import (
	"bufio"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
)

func main() {
	profilePath := flag.String("profile", "cover.out", "coverage profile to report on")
	basePath := flag.String("base", "", "profile to compare against (optional; a missing file means none)")
	title := flag.String("title", "pkg and internal", "what the profile covers, for the report's heading")
	markdownPath := flag.String("markdown", "", "write the Markdown report here")
	badgePath := flag.String("badge", "", "write a coverage badge SVG here")
	minPercent := flag.Float64("min", 0, "fail when the total coverage is below this percentage")
	flag.Parse()

	head, err := readProfile(*profilePath)
	if err != nil {
		log.Fatal(err)
	}
	var base profile
	if *basePath != "" {
		if base, err = readProfile(*basePath); err != nil && !os.IsNotExist(err) {
			log.Fatal(err)
		}
	}

	total := head.Total().Percent()
	fmt.Printf("coverage: %s of %d statements\n", pct(total), head.Total().Statements)
	if *markdownPath != "" {
		report := markdownReport(*title, head, base, modulePath()+"/")
		if err := os.WriteFile(*markdownPath, []byte(report), 0o644); err != nil {
			log.Fatal(err)
		}
	}
	if *badgePath != "" {
		if err := os.WriteFile(*badgePath, []byte(badgeSVG(total)), 0o644); err != nil {
			log.Fatal(err)
		}
	}
	if total < *minPercent {
		log.Fatalf("coverage %s is below the required %s", pct(total), pct(*minPercent))
	}
}

func readProfile(path string) (profile, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	p, err := parseProfile(f)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return p, nil
}

// modulePath reads the module path from ./go.mod, so the report shows
// files by their path in the repository; "" without one.
func modulePath() string {
	f, err := os.Open("go.mod")
	if err != nil {
		return ""
	}
	defer func() { _ = f.Close() }()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		if rest, ok := strings.CutPrefix(sc.Text(), "module "); ok {
			return strings.TrimSpace(rest)
		}
	}
	return ""
}
