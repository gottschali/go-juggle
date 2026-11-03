package siteswap

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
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
			got := s.pattern().validate() == nil
			require.Equal(t, want, got, "%v: pattern says valid %v, vanilla %v", heights, got, want)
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
			require.Equal(t, want, trimmed(got[i]), "%v, beat %d: state %v, vanilla %v", s.heights, i, got[i], st)
		}
		require.Equal(t, s.Prime(), p.prime(), "%v: prime %v, vanilla %v", s.heights, p.prime(), s.Prime())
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

func TestPatternExcitedMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		got, want := s.pattern().excited(), s.Excited()
		require.Equal(t, want, got, "%v: excited %v, vanilla %v", s.heights, got, want)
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

func TestPatternCompositionMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		var got, want []string
		for _, part := range s.pattern().composition() {
			got = append(got, part.String())
		}
		for _, part := range s.Composition() {
			want = append(want, part.String())
		}
		require.Equal(t, want, got, "%v: composition %v, vanilla %v", s.heights, got, want)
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
			err := part.validate()
			require.NoError(t, err)
			assert.True(t, part.prime(), "%s: part %s is not a valid prime pattern (%v)", notation, part, err)
		}
		assert.Equal(t, want, got, "%s composition = %v, want %v", notation, got, want)
	}
}

func TestPatternCanonicalMatchesVanilla(t *testing.T) {
	eachValidVanilla(func(s *VanillaSiteswap) {
		p := s.pattern()
		got, want := p.canonical().String(), s.Normalize().String()
		require.Equal(t, want, got, "%v: canonical %s, vanilla %s", s.heights, got, want)
		got, want = p.canonicalRotation().String(), s.normalizeRotation().String()
		require.Equal(t, want, got, "%v: canonical rotation %s, vanilla %s", s.heights, got, want)
		gotR, wantR := p.repeated(), s.Repeated()
		require.Equal(t, wantR, gotR, "%v: repeated %v, vanilla %v", s.heights, gotR, wantR)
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
