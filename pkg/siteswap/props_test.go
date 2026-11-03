package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// patternOf reads a notation into its pattern, vanilla or not.
func patternOf(t *testing.T, notation string) *pattern {
	t.Helper()
	v, p, err := read(notation)
	require.NoError(t, err, notation)
	if v != nil {
		return v.pattern()
	}
	return p
}

func TestPropPaths(t *testing.T) {
	tests := []struct {
		notation string
		span     int
		full     int
		props    int
		orbits   int
	}{
		// an odd period swaps the hands every period
		{"3", 2, 6, 3, 1},
		{"4", 2, 4, 4, 1},
		{"5", 2, 10, 5, 1},
		{"6", 2, 6, 6, 1},
		{"441", 6, 18, 3, 1},
		// the 3 of 531 is an orbit of its own
		{"531", 6, 6, 3, 2},
		// 741 has one site orbit, but its sum is even: two orbits of
		// hands, and four props that return after 12 beats
		{"741", 6, 12, 4, 1},
		{"51", 2, 6, 3, 1},
		{"40", 2, 4, 2, 1},
	}
	for _, tt := range tests {
		t.Run(tt.notation, func(t *testing.T) {
			p := patternOf(t, tt.notation)
			assert.Equal(t, tt.span, p.span(), "span")
			assert.Len(t, p.state(0), tt.props, "props in the air")
			_, orbits := p.siteOrbits()
			assert.Equal(t, tt.orbits, orbits, "site orbits")
			assert.Equal(t, tt.full, p.fullPeriod(), "full period")
		})
	}
}

// TestFullPeriodIsTheSmallestRepeat checks the full period against the
// flights themselves: shifted by it every prop does the same, and by no
// smaller multiple of the span.
func TestFullPeriodIsTheSmallestRepeat(t *testing.T) {
	notations := []string{
		"3", "4", "5", "441", "531", "741", "51", "40", "633", "7531", "97531", "55514",
		"(4,2x)(2x,4)", "(4,2x)*", "(4,4)", "(6x,4)*", "[34]1", "[43]23", "[54]1", "[32]", "<3p|3p>", "<3p3|3p3>",
	}
	for _, notation := range notations {
		t.Run(notation, func(t *testing.T) {
			p := patternOf(t, notation)
			full := p.fullPeriod()
			require.Zero(t, full%p.span())
			flights := p.flights(3 * full)

			shifted := func(by int) bool {
				type key struct{ beat, hand, index int }
				at := map[key]Flight{}
				for _, f := range flights {
					at[key{f.Beat, f.Hand, f.Index}] = f
				}
				for _, f := range flights {
					if f.Beat+by >= 3*full {
						continue
					}
					g, ok := at[key{f.Beat + by, f.Hand, f.Index}]
					if !ok || g.Prop != f.Prop || g.Height != f.Height || g.To != f.To {
						return false
					}
				}
				return true
			}
			assert.True(t, shifted(full), "the props do not repeat after %d beats", full)
			for by := p.span(); by < full; by += p.span() {
				assert.False(t, shifted(by), "the props already repeat after %d beats, not %d", by, full)
			}
		})
	}
}

// TestFlightsAreEveryThrowOnce checks that each throw of the pattern in
// the time shown is made by exactly one prop, and that the props are as
// many as the pattern has.
func TestFlightsAreEveryThrowOnce(t *testing.T) {
	for _, notation := range []string{"3", "441", "741", "(4,2x)(2x,4)", "(6x,4)*", "[34]1", "[43]23", "<3p|3p>"} {
		t.Run(notation, func(t *testing.T) {
			p := patternOf(t, notation)
			const beats = 60
			flights := p.flights(beats)
			assert.Len(t, flights, len(p.slots(beats)))
			props := map[int]bool{}
			for _, f := range flights {
				props[f.Prop] = true
			}
			assert.Len(t, props, p.props())
			// a prop is thrown again where it landed
			last := map[int]Flight{}
			for _, f := range flights {
				if prev, ok := last[f.Prop]; ok {
					assert.Equal(t, prev.Beat+int(prev.Height), f.Beat, "prop %d", f.Prop)
					assert.Equal(t, prev.To, f.Hand, "prop %d", f.Prop)
				}
				last[f.Prop] = f
			}
		})
	}
}

// oldPropColors is jugglingGraph.ts's propColorsOf, the simulation the
// frontend used for vanilla: the identity of the prop at every beat.
func oldPropColors(heights []Height, beats int) []int {
	period := len(heights)
	maxHeight := 0
	for _, h := range heights {
		maxHeight = max(maxHeight, int(h))
	}
	warmup := (maxHeight + period - 1) / period * period
	total := warmup + beats
	raw := make([]int, total)
	for i := range raw {
		raw[i] = -1
	}
	synthetic := 0
	for beat := range total {
		if raw[beat] == -1 {
			raw[beat] = synthetic
			synthetic++
		}
		h := int(heights[beat%period])
		if h > 0 && beat+h < total {
			raw[beat+h] = raw[beat]
		}
	}
	return raw[warmup:]
}

// TestFlightsMatchTheFrontendSimulation checks the prop of every throw
// against the simulation the web app used: they must group the throws into
// the same props, whatever they number them.
func TestFlightsMatchTheFrontendSimulation(t *testing.T) {
	const beats = 48
	for n := 1; n <= 5; n++ {
		heights := make([]Height, n)
		for {
			s := Vanilla(heights...)
			if s.Validate() == nil && s.Props() > 0 {
				old := oldPropColors(heights, beats)
				// the old simulation numbers a prop for each beat's source
				// throw; only throws (not gaps) are props to compare
				got := map[int]int{}
				for _, f := range s.pattern().flights(beats) {
					got[f.Beat] = f.Prop
				}
				byOld := map[int]int{}
				byNew := map[int]int{}
				for beat, h := range heights2(heights, beats) {
					if h == 0 {
						continue
					}
					o, n := old[beat], got[beat]
					if prev, ok := byOld[o]; ok {
						require.Equal(t, prev, n, "%v: beat %d is one prop to the old code, not to the new", heights, beat)
					}
					if prev, ok := byNew[n]; ok {
						require.Equal(t, prev, o, "%v: beat %d is one prop to the new code, not to the old", heights, beat)
					}
					byOld[o], byNew[n] = n, o
				}
			}
			i := 0
			for i < n && heights[i] == 7 {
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

func heights2(heights []Height, beats int) []Height {
	out := make([]Height, beats)
	for i := range out {
		out[i] = heights[i%len(heights)]
	}
	return out
}
