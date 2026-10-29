package siteswap

import (
	"reflect"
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
