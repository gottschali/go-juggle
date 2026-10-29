package siteswap

import (
	"reflect"
	"slices"
	"testing"
)

// TestPatternValidateMatchesVanilla checks pattern.validate against the
// vanilla siteswap's own check on every throw sequence of up to 5 beats
// with heights 0 to 6, valid and invalid alike.
func TestPatternValidateMatchesVanilla(t *testing.T) {
	const maxHeight = 6
	for n := 1; n <= 5; n++ {
		heights := make([]Height, n)
		for {
			s := Vanilla(heights...)
			want := s.Validate() == nil
			if got := s.pattern().validate() == nil; got != want {
				t.Fatalf("%v: pattern says valid %v, vanilla %v", heights, got, want)
			}
			i := 0
			for i < n && heights[i] == maxHeight {
				heights[i] = 0
				i++
			}
			if i == n {
				break
			}
			heights[i]++
		}
	}
}

func TestPatternValidateGeneratedMultiplex(t *testing.T) {
	for period := uint(1); period <= 4; period++ {
		for _, ss := range GenerateMultiplexPatterns(3, period, 5, 2, nil) {
			if err := mustPattern(t, ss.Notation).validate(); err != nil {
				t.Errorf("generated %s: %v", ss.Notation, err)
			}
		}
	}
}

// TestPatternAsterisk checks that an asterisk spells out the mirrored half:
// (4,2x)* is (4,2x)(2x,4).
func TestPatternAsterisk(t *testing.T) {
	for starred, spelled := range map[string]string{
		"(4,2x)*":        "(4,2x)(2x,4)",
		"(6x,4)*":        "(6x,4)(4,6x)",
		"(4,4)(4x,0)*":   "(4,4)(4x,0)(4,4)(0,4x)",
		"([44],2)(2,0)*": "([44],2)(2,0)(2,[44])(0,2)",
	} {
		a, b := mustPattern(t, starred), mustPattern(t, spelled)
		if !reflect.DeepEqual(a, b) {
			t.Errorf("%s = %+v, want %s = %+v", starred, a, spelled, b)
		}
	}
}

func mustPattern(t *testing.T, notation string) *pattern {
	t.Helper()
	w, err := parse(notation)
	if err != nil {
		t.Fatalf("parse(%s): %v", notation, err)
	}
	if w.v != nil {
		return w.v.pattern()
	}
	p, err := w.m.pattern()
	if err != nil {
		t.Fatalf("%s: %v", notation, err)
	}
	return p
}

// eachValidVanilla calls fn with every valid throw sequence of up to 5
// beats with heights 0 to 6.
func eachValidVanilla(fn func(*VanillaSiteswap)) {
	const maxHeight = 6
	for n := 1; n <= 5; n++ {
		heights := make([]Height, n)
		for {
			if s := Vanilla(slices.Clone(heights)...); s.Validate() == nil {
				fn(s)
			}
			i := 0
			for i < n && heights[i] == maxHeight {
				heights[i] = 0
				i++
			}
			if i == n {
				break
			}
			heights[i]++
		}
	}
}

// trimmed is a one-hand state without the empty beats at its end, as the
// vanilla and multiplex states write it.
func trimmed(st patternState) []int {
	row := st[0]
	for len(row) > 0 && row[len(row)-1] == 0 {
		row = row[:len(row)-1]
	}
	return row
}

func TestPatternStatesMatchVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		p := s.pattern()
		got := p.states()
		for i, st := range slices.Collect(s.vanillaStates()) {
			want := make([]int, 0)
			for b := 0; st>>b > 0; b++ {
				want = append(want, int(st>>b&1))
			}
			if !slices.Equal(trimmed(got[i]), want) {
				t.Fatalf("%v, beat %d: state %v, vanilla %v", s.heights, i, got[i], st)
			}
		}
		if p.prime() != s.Prime() {
			t.Fatalf("%v: prime %v, vanilla %v", s.heights, p.prime(), s.Prime())
		}
	})
}

func TestPatternStatesMatchMultiplex(t *testing.T) {
	compared := 0
	for period := uint(1); period <= 4; period++ {
		for _, ss := range GenerateMultiplexPatterns(3, period, 5, 2, nil) {
			w, err := parse(ss.Notation)
			if err != nil || w.m == nil || w.Validate() != nil {
				continue // the plain patterns are checked against vanilla
			}
			got := mustPattern(t, ss.Notation).states()
			for i, st := range w.m.states {
				if !slices.Equal(trimmed(got[i]), []int(st.TrimRight())) {
					t.Fatalf("%s, beat %d: state %v, multiplex %v", ss.Notation, i, got[i], st)
				}
				compared++
			}
		}
	}
	if compared == 0 {
		t.Fatal("no multiplex states compared")
	}
}

func TestPatternPrime(t *testing.T) {
	for notation, want := range map[string]bool{
		"(4,4)":                true,
		"(4,4)(4,4)":           false,
		"(4,2x)*":              true,
		"(8,8)(4,4)":           true,
		"(8,8)(4,4)(8,8)(4,4)": false,
		"<3|3>":                true,
		"<33|33>":              false,
		"[33]33":               true,
		"[33]33[33]33":         false,
	} {
		if got := mustPattern(t, notation).prime(); got != want {
			t.Errorf("%s prime = %v, want %v", notation, got, want)
		}
	}
}

func TestPatternExcitedMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		if got, want := s.pattern().excited(), s.Excited(); got != want {
			t.Fatalf("%v: excited %v, vanilla %v", s.heights, got, want)
		}
	})
}

func TestPatternExcited(t *testing.T) {
	for notation, want := range map[string]bool{
		"(4,4)":     false,
		"(4,2x)*":   false, // 3 props: two ground states, one per side
		"<3|3>":     false,
		"[22]":      false,
		"[54][22]2": false, // 22100: two catches a beat, filled in order
		"[33]33":    true,  // 211, 112, 121: never 22
	} {
		if got := mustPattern(t, notation).excited(); got != want {
			t.Errorf("%s excited = %v, want %v", notation, got, want)
		}
	}
}

// TestPatternString checks that a pattern writes back the notation it was
// read from, with an asterisk where the second half mirrors the first.
func TestPatternString(t *testing.T) {
	for notation, want := range map[string]string{
		"531":             "531",
		"501":             "501",
		"[43]23":          "[43]23",
		"(4,4)":           "(4,4)",
		"(4x,4x)":         "(4x,4x)",
		"(6x,4)(4,6x)":    "(6x,4)*",
		"([44],4)(4,0)":   "([44],4)(4,0)",
		"(4,2x)*":         "(4,2x)*",
		"(4,2x)(2x,4)":    "(4,2x)*",
		"(4,4)(4,4)":      "(4,4)(4,4)", // a repeat, not mirrored halves
		"<3|3>":           "<3|3>",
		"<4p3|3p4>":       "<4p3|3p4>",
		"<(4p,4)|(4p,4)>": "<(4p,4)|(4p,4)>",
	} {
		if got := mustPattern(t, notation).String(); got != want {
			t.Errorf("%s writes %s, want %s", notation, got, want)
		}
	}
}

func TestPatternCompositionMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		var got, want []string
		for _, part := range s.pattern().composition() {
			got = append(got, part.String())
		}
		for _, part := range s.Composition() {
			want = append(want, part.String())
		}
		if !slices.Equal(got, want) {
			t.Fatalf("%v: composition %v, vanilla %v", s.heights, got, want)
		}
	})
}

func TestPatternComposition(t *testing.T) {
	for notation, want := range map[string][]string{
		"(4,4)":             {"(4,4)"},
		"(4,4)(4,4)":        {"(4,4)", "(4,4)"},
		"(0,0)(2,2)(4,4)":   {"(2,2)", "(0,0)(4,4)"},
		"(0,2)(2,2)(2x,4x)": {"(2,2)", "(0,2)(2x,4x)"},
		"[33]33[33]33":      {"[33]33", "[33]33"},
		"<33|33>":           {"<3|3>", "<3|3>"},
	} {
		p := mustPattern(t, notation)
		var got []string
		for _, part := range p.composition() {
			got = append(got, part.String())
			if err := part.validate(); err != nil || !part.prime() {
				t.Errorf("%s: part %s is not a valid prime pattern (%v)", notation, part, err)
			}
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s composition = %v, want %v", notation, got, want)
		}
	}
}

func TestPatternCanonicalMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		p := s.pattern()
		if got, want := p.canonical().String(), s.Normalize().String(); got != want {
			t.Fatalf("%v: canonical %s, vanilla %s", s.heights, got, want)
		}
		if got, want := p.canonicalRotation().String(), s.normalizeRotation().String(); got != want {
			t.Fatalf("%v: canonical rotation %s, vanilla %s", s.heights, got, want)
		}
		if got, want := p.repeated(), s.Repeated(); got != want {
			t.Fatalf("%v: repeated %v, vanilla %v", s.heights, got, want)
		}
	})
}

func TestPatternCanonical(t *testing.T) {
	for notation, want := range map[string]string{
		"(4,4)":                "(4,4)",
		"(4,4)(4,4)":           "(4,4)",
		"(8,8)(4,4)(8,8)(4,4)": "(8,8)(4,4)",
		"(4,4)(8,8)":           "(8,8)(4,4)",
		"(4,2x)(2x,4)":         "(4,2x)*", // the asterisk where it fits
		"(2x,4)*":              "(4,2x)*", // the hands swapped
		"(6x,4)*":              "(6x,4)*",
		"(4,6x)*":              "(6x,4)*",        // the familiar mirror
		"(4x,4x)(0,4x)*":       "(4x,4x)(4x,0)*", // likewise
		"[34]3[43]3":           "[43]3",
		"3[33]3":               "[33]33",
		"<33|33>":              "<3|3>",
		"144144":               "441",
	} {
		if got := mustPattern(t, notation).canonical().String(); got != want {
			t.Errorf("%s canonical = %s, want %s", notation, got, want)
		}
	}
}
