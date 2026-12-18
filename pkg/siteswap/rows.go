package siteswap

// Juggler rows write a passing pattern as passers do on passing.zone and
// in Bonauer's Passing Pattern Notations: a line per juggler, A first, a
// column per beat they all throw on, and after a pass's height the letter
// of the juggler who catches it:
//
//	3B 3 3
//	3A 3 3
//
// is the 3-count, <3p33|3p33>. On one line, | separates the rows:
// 3B 3 3 | 3A 3 3. The rows are a way in and a way out, but the pattern is
// stored and linked as <|> (ADR 0013).

import (
	"fmt"
	"strings"
)

// looksLikeRows reports whether notation is written in juggler rows: it
// has no other notation's brackets, and has several rows or a throw
// naming its catcher, like 3B.
func looksLikeRows(notation string) bool {
	s := strings.TrimSpace(notation)
	if s == "" || strings.ContainsAny(s, "<({[") {
		return false
	}
	if strings.ContainsAny(s, "\n|") {
		return true
	}
	for token := range strings.FieldsSeq(s) {
		if _, catcher, ok := splitRowThrow(token); ok && catcher != "" {
			return true
		}
	}
	return false
}

// splitRowThrow splits a row's throw into its height and the letter of
// the juggler who catches it, "" for a self: 3B is 3 and B. A height is
// digits or one letter a to o, as elsewhere.
func splitRowThrow(token string) (height, catcher string, ok bool) {
	height = token
	if last := token[len(token)-1]; 'A' <= last && last <= 'J' {
		height, catcher = token[:len(token)-1], token[len(token)-1:]
	}
	switch {
	case height == "":
		return "", "", false
	case len(height) == 1 && 'a' <= height[0] && height[0] <= 'o':
		return height, catcher, true
	}
	for _, r := range height {
		if r < '0' || r > '9' {
			return "", "", false
		}
	}
	return height, catcher, true
}

// passingFromRows writes juggler rows as passing notation: 3B 3 3 over
// 3A 3 3 is <3pB,3,3|3pA,3,3>, which the parser reads.
func passingFromRows(notation string) (string, error) {
	var rows [][]string
	for line := range strings.Lines(notation) {
		for row := range strings.SplitSeq(line, "|") {
			if throws := strings.Fields(row); len(throws) > 0 {
				rows = append(rows, throws)
			}
		}
	}
	switch {
	case len(rows) < 2:
		return "", fmt.Errorf("juggler rows need a line per juggler, at least two")
	case len(rows) > 10:
		return "", fmt.Errorf("juggler rows name at most 10 jugglers, A to J, not %d", len(rows))
	}
	jugglers := make([]string, len(rows))
	for j, row := range rows {
		if len(row) != len(rows[0]) {
			return "", fmt.Errorf("juggler %s has %d throws, juggler A %d: every juggler throws on every beat", jugglerLetter(j), len(row), len(rows[0]))
		}
		throws := make([]string, len(row))
		for i, token := range row {
			height, catcher, ok := splitRowThrow(token)
			if !ok {
				return "", fmt.Errorf("juggler %s, beat %d: %q is not a height, followed by the catcher's letter for a pass (3B)", jugglerLetter(j), i+1, token)
			}
			throws[i] = height
			if catcher != "" {
				throws[i] += "p" + catcher
			}
		}
		jugglers[j] = strings.Join(throws, ",")
		if len(throws) == 1 {
			// a lone throw ends in a comma, or 11 would read as 1 and 1
			jugglers[j] += ","
		}
	}
	return "<" + strings.Join(jugglers, "|") + ">", nil
}

// rows writes an async passing pattern as juggler rows, each throw its
// height and, for a pass, the catcher's letter; nil for any other
// pattern, which rows cannot write, and for more jugglers than letters
// name, A to J.
func (p *pattern) rows() [][]string {
	if p.jugglers() < 2 || p.jugglers() > 10 || p.handsPer != 1 || p.multiplex() > 1 || p.poly() {
		return nil
	}
	rows := make([][]string, p.hands)
	for j := range rows {
		rows[j] = make([]string, p.period)
		for t := range p.period {
			throws := p.throws[t][j]
			if len(throws) == 0 {
				rows[j][t] = "0"
				continue
			}
			th := throws[0]
			rows[j][t] = th.height.String()
			if p.passed(j, th) {
				rows[j][t] += jugglerLetter(th.to)
			}
		}
	}
	return rows
}
