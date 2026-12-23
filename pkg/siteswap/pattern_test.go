package siteswap

import (
	"encoding/json"
	"reflect"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestPatternValidateGeneratedMultiplex(t *testing.T) {
	for period := uint(1); period <= 4; period++ {
		for _, ss := range GenerateMultiplexPatterns(3, period, 5, 2, nil) {
			require.NoError(t, mustPattern(t, ss.Notation).validate(), "generated %s", ss.Notation)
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
		assert.Equal(t, b.throws, a.throws, "%s = %+v, want %s = %+v", starred, a, spelled, b)
	}
}

func mustPattern(t *testing.T, notation string) *pattern {
	t.Helper()
	parsed := must.OK(parse(notation))(t, "parse(%s)", notation)
	if v, ok := parsed.vanilla(); ok {
		return v.pattern()
	}
	return must.OK(parsed.pattern())(t, "%s", notation)
}

// eachVanilla calls fn with every throw sequence of up to 5 beats with
// heights 0 to 6, valid or not.
func eachVanilla(fn func(*VanillaSiteswap)) {
	const maxHeight = 6
	for n := 1; n <= 5; n++ {
		heights := make([]Height, n)
		for {
			fn(Vanilla(slices.Clone(heights)...))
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

// vanillaOnly are the Siteswap fields only VanillaSiteswap fills in.
var vanillaOnly = []string{"Name", "Difficulty", "Inverse", "Dual", "Entry", "Exit", "IsScramblable", "PassingInterface", "Prechac", "PrechacWords"}

// TestPatternMatchesVanilla is the one check that the general pattern
// model agrees with VanillaSiteswap's own code, on every throw sequence of
// up to 5 beats with heights 0 to 6: validity on all of them, and on the
// valid ones every field both dump, the composition and the canonical
// rotation (ADR 0004). A new analysis on pattern is checked here by
// filling its field in dump.
func TestPatternMatchesVanilla(t *testing.T) {
	eachVanilla(func(s *VanillaSiteswap) {
		p := s.pattern()
		valid := s.Validate() == nil
		require.Equal(t, valid, p.validate() == nil, "%v: valid", s.heights)
		if !valid {
			return
		}
		want, got := reflect.ValueOf(*s.Dump()), reflect.ValueOf(*p.dump())
		for i := range want.NumField() {
			name := want.Type().Field(i).Name
			if slices.Contains(vanillaOnly, name) || name == "States" && s.Props() == 0 {
				continue
			}
			// as the API sends them: a vanilla state and a one-hand
			// pattern state are different types that write the same
			require.JSONEq(t, string(must.OK(json.Marshal(want.Field(i).Interface()))(t)),
				string(must.OK(json.Marshal(got.Field(i).Interface()))(t)), "%v: %s", s.heights, name)
		}
		require.Equal(t, s.normalizeRotation().String(), p.canonicalRotation().String(),
			"%v: canonical rotation", s.heights)
	})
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
		got := mustPattern(t, notation).prime()
		assert.Equal(t, want, got, "%s prime = %v, want %v", notation, got, want)
	}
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
		got := mustPattern(t, notation).excited()
		assert.Equal(t, want, got, "%s excited = %v, want %v", notation, got, want)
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
		got := mustPattern(t, notation).String()
		assert.Equal(t, want, got, "%s writes %s, want %s", notation, got, want)
	}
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
			err := part.validate()
			require.NoError(t, err)
			assert.True(t, part.prime(), "%s: part %s is not a valid prime pattern (%v)", notation, part, err)
		}
		assert.Equal(t, want, got, "%s composition = %v, want %v", notation, got, want)
	}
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
		got := mustPattern(t, notation).canonical().String()
		assert.Equal(t, want, got, "%s canonical = %s, want %s", notation, got, want)
	}
}

// naiveCanonicalRotation is the O(n^2) reference for canonicalRotation:
// every rotation of the pattern and its mirror, each with its states worked
// out afresh, compared in full.
func naiveCanonicalRotation(p *pattern) *pattern {
	variants := []*pattern{p}
	if p.handsPer == 2 {
		variants = append(variants, p.mirror())
	}
	compare := compareRotationKeys(p.handsPer)
	var best *pattern
	for _, v := range variants {
		beats := v.throwingBeats()
		for k := range beats {
			r := v.part(rotated(beats, k))
			if best == nil || slices.CompareFunc(r.rotationKeys(), best.rotationKeys(), compare) < 0 {
				best = r
			}
		}
	}
	return best
}

func TestPatternCanonicalRotationMatchesNaive(t *testing.T) {
	notations := []string{
		"(4,4)(8,8)", "(4,2x)(2x,4)", "(4,6x)*", "(4x,4x)(0,4x)*", "(6x,4)(4,2x)(2,6x)",
		"([44],2)(2,0)*", "<33|33>", "<3p3|33p>", "<(4,4p)|(4p,4)>",
	}
	for period := uint(1); period <= 4; period++ {
		for _, ss := range GenerateMultiplex(3, period, 5, 2, nil) {
			notations = append(notations, ss.Notation)
		}
	}
	for _, notation := range notations {
		p := mustPattern(t, notation)
		got, want := p.canonicalRotation().String(), naiveCanonicalRotation(p).String()
		require.Equal(t, want, got, "%s: canonical rotation %s, naive %s", notation, got, want)
	}
}
