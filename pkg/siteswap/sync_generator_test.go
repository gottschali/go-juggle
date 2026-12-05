package siteswap

import (
	"fmt"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func notations(ss []*Siteswap) []string {
	out := make([]string, len(ss))
	for i, s := range ss {
		out[i] = s.Notation
	}
	return out
}

func TestGenerateSync(t *testing.T) {
	tests := []struct {
		props     int
		period    int
		maxHeight Height
		expected  []string
	}{
		{props: 2, period: 1, maxHeight: 2, expected: []string{"(2,2)", "(2x,2x)"}},
		{props: 3, period: 1, maxHeight: 4, expected: []string{"(4,2)", "(4x,2x)"}},
		{props: 4, period: 1, maxHeight: 4, expected: []string{"(4,4)", "(4x,4x)"}},
		{props: 3, period: 2, maxHeight: 4, expected: []string{
			"(4,2)(2x,4x)", "(4,2)(4,2)", "(4,2x)(4x,2)", "(4,2x)*",
			"(4,4)(4,0)", "(4x,2)*", "(4x,2x)(4x,2x)", "(4x,4x)(4,0)",
		}},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("%d props period %d height %d", tt.props, tt.period, tt.maxHeight), func(t *testing.T) {
			got := must.OK(NewSyncGenerator(tt.props, tt.period, tt.maxHeight).Generate())(t)
			assert.Equal(t, tt.expected, notations(got))
		})
	}
}

// bruteForceSync is every sync pattern of n pairs with the given props,
// throws up to maxHeight and up to multiplex props thrown at once, by
// trying every set of throws in every hand, as canonical notations.
func bruteForceSync(props, n int, maxHeight Height, multiplex int) []string {
	var throws []patternThrow // to is 1 for a crossing throw here
	for h := Height(2); h <= maxHeight; h += 2 {
		throws = append(throws, patternThrow{h, 0}, patternThrow{h, 1})
	}
	// the throws a hand can make at once: every multiset of up to
	// multiplex of them, in order
	var options [][]patternThrow
	var pick func(from int, chosen []patternThrow)
	pick = func(from int, chosen []patternThrow) {
		options = append(options, slices.Clone(chosen))
		if len(chosen) == multiplex {
			return
		}
		for i := from; i < len(throws); i++ {
			pick(i, append(chosen, throws[i]))
		}
	}
	pick(0, nil)
	choice := make([]int, 2*n)
	seen := map[string]bool{}
	for {
		p := newPattern(2*n, 2)
		p.step, p.handsPer = 2, 2
		for i, c := range choice {
			beat, hand := 2*(i/2), i%2
			for _, th := range options[c] {
				p.add(beat, hand, patternThrow{height: th.height, to: hand ^ th.to})
			}
		}
		if p.validate() == nil && p.props() == props {
			seen[p.sorted().canonicalRotation().String()] = true
		}
		i := 0
		for ; i < len(choice) && choice[i] == len(options)-1; i++ {
			choice[i] = 0
		}
		if i == len(choice) {
			break
		}
		choice[i]++
	}
	out := make([]string, 0, len(seen))
	for s := range seen {
		out = append(out, s)
	}
	slices.Sort(out)
	return out
}

func TestGenerateSyncFindsEveryPattern(t *testing.T) {
	cases := []struct {
		props, n, multiplex int
		maxHeight           Height
	}{}
	for props := 1; props <= 4; props++ {
		for n := 1; n <= 3; n++ {
			for _, maxHeight := range []Height{4, 6} {
				if maxHeight >= Height(props) {
					cases = append(cases, struct {
						props, n, multiplex int
						maxHeight           Height
					}{props, n, 1, maxHeight})
				}
			}
		}
	}
	for props := 2; props <= 4; props++ {
		for n := 1; n <= 2; n++ {
			cases = append(cases, struct {
				props, n, multiplex int
				maxHeight           Height
			}{props, n, 2, 4})
		}
	}
	for _, c := range cases {
		t.Run(fmt.Sprintf("%d props period %d height %d multiplex %d", c.props, c.n, c.maxHeight, c.multiplex), func(t *testing.T) {
			got := must.OK(NewSyncGenerator(c.props, c.n, c.maxHeight).WithMultiplex(c.multiplex).Generate())(t)
			want := bruteForceSync(c.props, c.n, c.maxHeight, c.multiplex)
			require.NotEmpty(t, want)
			assert.Equal(t, want, notations(got))
			for _, s := range got {
				assert.True(t, s.Valid, s.Notation)
				assert.Equal(t, c.props, s.Props, s.Notation)
			}
		})
	}
}

func TestGenerateSyncHeights(t *testing.T) {
	got := must.OK(NewSyncGenerator(3, 2, 4).WithHeights([]Height{2, 4}).Generate())(t)
	assert.Equal(t, []string{
		"(4,2)(2x,4x)", "(4,2)(4,2)", "(4,2x)(4x,2)", "(4,2x)*", "(4x,2)*", "(4x,2x)(4x,2x)",
	}, notations(got))

	got = must.OK(NewSyncGenerator(3, 2, 4).WithMustHeights([]Height{4, 4, 4}).Generate())(t)
	assert.Equal(t, []string{"(4,4)(4,0)", "(4x,4x)(4,0)"}, notations(got))
}

func TestGenerateSyncStreams(t *testing.T) {
	var got []string
	_, err := NewSyncGenerator(3, 2, 4).WithPeriodRange(1, 2).WithPatternFunc(func(s *Siteswap) bool {
		got = append(got, s.Notation)
		return len(got) < 2
	}).Generate()
	require.NoError(t, err)
	assert.Len(t, got, 2)
}

func TestGenerateSyncRejects(t *testing.T) {
	_, err := NewSyncGenerator(5, 1, 4).Generate()
	require.Error(t, err)
	_, err = NewSyncGenerator(3, 2, 4).WithPeriodRange(2, 1).Generate()
	require.Error(t, err)
	_, err = NewSyncGenerator(3, 2, 4).WithMultiplex(0).Generate()
	require.Error(t, err)
}

func TestPatternSingleOrbit(t *testing.T) {
	for notation, want := range map[string]bool{
		"(4x,4x)": true, "(4,4)": false, "(4x,2x)": true, "(4,2)": false, "(4,4)(4,0)": false, "[43]14": false,
	} {
		assert.Equal(t, want, must.OK(New(notation))(t).IsSingleOrbit, notation)
	}
}

func TestSlide(t *testing.T) {
	for notation, want := range map[string][]string{
		"3":       {"(4x,2x)"},
		"51":      {"(4x,2x)"},
		"15":      {"(4x,2x)"},
		"(4x,2x)": {"3", "51"},
		"(4,2x)*": {"4413"},
		"(6x,4)*": {"7445"},
		"(4,4)":   {"4"},
		"5551":    {"(6x,4x)(2x,4x)"},
	} {
		got := must.OK(Slide(notation))(t)
		assert.Equal(t, want, notations(got), notation)
		assert.Equal(t, want, must.OK(NewWithSlides(notation))(t).Slides, notation)
		// sliding back gives the pattern again
		for _, s := range got {
			back := notations(must.OK(Slide(s.Notation))(t))
			assert.Contains(t, back, must.OK(New(notation))(t).Normalized, "%s back from %s", notation, s.Notation)
		}
	}
	for _, notation := range []string{"531", "441", "({4,4,4},{6,6})", "<3|3>"} {
		_, err := Slide(notation)
		require.Error(t, err, notation)
		assert.Empty(t, must.OK(NewWithSlides(notation))(t).Slides, notation)
	}
}
