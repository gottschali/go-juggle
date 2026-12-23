package siteswap

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestDual(t *testing.T) {
	tt := []struct{ pattern, dual string }{
		{"552", "633"},
		{"633", "552"},
		// self-dual: the high flash, 62340 and arithmetic progressions
		{"666000", "666000"},
		{"62340", "62340"},
		{"12345", "45123"},
		{"741", "741"},
		{"714", "714"},
		{"9753", "9753"},
		{"3", "3"},
		{"0", "0"},
		// a throw higher than 2b has none
		{"900", ""},
		{"8000", ""},
		// multiplex: each beat filled up to two throws, 2b/2 - t
		{"[43]23", "[41][42]1"},
		{"[41][42]1", "[43]23"},
		{"[22]", "[22]"},
		{"[54]1", "[54]1"},
		// 4 props three at a time: 3 doesn't divide 8
		{"[211]", ""},
		// a throw higher than 2b/m
		{"[62]0", ""},
		// sync and passing have none
		{"(4,2x)*", ""},
		{"<3p|3p>", ""},
	}
	for _, test := range tt {
		t.Run(test.pattern, func(t *testing.T) {
			s := must.OK(New(test.pattern))(t, "unexpected parsing err")
			assert.Equal(t, test.dual, s.Dual)
		})
	}
}

// checkDual checks a valid pattern's dual: a pattern for as many props,
// whose own dual is the pattern again. For vanilla, ground state and prime
// carry over too.
func checkDual(t *testing.T, p *pattern, vanilla bool) {
	t.Helper()
	d, ok := p.dual()
	if !ok {
		return
	}
	name := p.String()
	require.NoError(t, d.validate(), "%s: dual %s", name, d)
	assert.Equal(t, p.props(), d.props(), "%s: props", name)
	if vanilla {
		assert.Equal(t, p.excited(), d.excited(), "%s: excited", name)
		assert.Equal(t, p.prime(), d.prime(), "%s: prime", name)
	}
	dd, ok := d.dual()
	require.True(t, ok, "%s: dual %s has none", name, d)
	assert.Equal(t, p.canonical().String(), dd.canonical().String(), "%s: involution", name)
}

func TestDualProperties(t *testing.T) {
	eachVanilla(func(s *VanillaSiteswap) {
		if s.Validate() != nil {
			return
		}
		p := s.pattern()
		_, ok := p.dual()
		assert.Equal(t, int(s.Height()) <= 2*s.Props(), ok, "%v: has a dual", s.heights)
		checkDual(t, p, true)
	})
}

// TestMultiplexDualProperties checks every solo multiplex pattern of up to
// 3 beats, two throws a beat at most, heights 0 to 6.
func TestMultiplexDualProperties(t *testing.T) {
	var beats []string
	for a := range 7 {
		beats = append(beats, Height(a).String())
		for b := 1; b <= a; b++ {
			beats = append(beats, "["+Height(a).String()+Height(b).String()+"]")
		}
	}
	duals := 0
	for n := 1; n <= 3; n++ {
		idx := make([]int, n)
		for {
			var sb strings.Builder
			for _, i := range idx {
				sb.WriteString(beats[i])
			}
			if _, p, err := read(sb.String()); err == nil && p != nil {
				if _, ok := p.dual(); ok {
					duals++
				}
				checkDual(t, p, false)
			}
			i := 0
			for i < n && idx[i] == len(beats)-1 {
				idx[i] = 0
				i++
			}
			if i == n {
				break
			}
			idx[i]++
		}
	}
	assert.Positive(t, duals)
}
