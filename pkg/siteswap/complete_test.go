package siteswap

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// completed parses every completion of prefix, which must be valid and
// begin with the prefix as typed.
func completed(t *testing.T, prefix string, opts CompleteOptions) []*Siteswap {
	t.Helper()
	got := Complete(prefix, opts)
	require.NotEmpty(t, got, prefix)
	res := make([]*Siteswap, len(got))
	for i, p := range got {
		require.True(t, strings.HasPrefix(p, prefix), p)
		s, err := New(p)
		require.NoError(t, err, p)
		res[i] = s
	}
	return res
}

func TestCompleteNotations(t *testing.T) {
	for _, c := range []struct {
		prefix string
		opts   CompleteOptions
		first  string
	}{
		{"53", CompleteOptions{}, "531"},
		{"(4,", CompleteOptions{}, "(4,2)"},
		{"(4,2x)", CompleteOptions{}, "(4,2x)(2x,4)"},
		{"(4,2x)(4x", CompleteOptions{}, "(4,2x)(4x,2)"},
		{"(", CompleteOptions{}, "(2,2)"},
		{"[43]", CompleteOptions{Multiplex: 2}, "[43]1"},
		{"[4", CompleteOptions{Multiplex: 2}, "[41]"},
		{"[4,", CompleteOptions{Multiplex: 2}, "[4,1]"},
		{"([4", CompleteOptions{Multiplex: 2}, ""},
		{"<3p", CompleteOptions{}, "<3p|1p>"},
		{"<3p|", CompleteOptions{}, "<3p|1p>"},
		{"<4p3", CompleteOptions{}, "<4p3|1p2>"},
		{"<(4p,", CompleteOptions{}, ""},
		{"<3p|3p", CompleteOptions{Jugglers: 3}, "<3p|3p|1p>"},
		{"< 3p3 | 3p", CompleteOptions{}, ""},
	} {
		t.Run(c.prefix, func(t *testing.T) {
			completed(t, c.prefix, c.opts)
			if c.first != "" {
				assert.Equal(t, c.first, Complete(c.prefix, c.opts)[0])
			}
		})
	}
}

func TestCompleteConstraints(t *testing.T) {
	for _, c := range []struct {
		name   string
		prefix string
		opts   CompleteOptions
		check  func(t *testing.T, s *Siteswap)
	}{
		{"props", "5", CompleteOptions{Props: 3}, func(t *testing.T, s *Siteswap) {
			assert.Equal(t, 3, s.Props)
		}},
		{"sync props", "(4,", CompleteOptions{Props: 3}, func(t *testing.T, s *Siteswap) {
			assert.Equal(t, 3, s.Props)
		}},
		{"max height", "4", CompleteOptions{MaxHeight: 5}, func(t *testing.T, s *Siteswap) {
			assert.LessOrEqual(t, int(s.MaxHeight), 5)
		}},
		{"exact period", "5", CompleteOptions{MinPeriod: 4, MaxPeriod: 4}, func(t *testing.T, s *Siteswap) {
			assert.Equal(t, 4, s.Period)
		}},
		{"multiple of", "5", CompleteOptions{PeriodMultipleOf: 3}, func(t *testing.T, s *Siteswap) {
			assert.Zero(t, s.Period%3)
		}},
		{"coprime with", "9", CompleteOptions{PeriodCoprimeWith: 2}, func(t *testing.T, s *Siteswap) {
			assert.Equal(t, 1, s.Period%2)
		}},
		{"multiplex capacity", "[4", CompleteOptions{Multiplex: 2}, func(t *testing.T, s *Siteswap) {
			assert.LessOrEqual(t, s.Multiplex, 2)
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			for _, s := range completed(t, c.prefix, c.opts) {
				c.check(t, s)
			}
		})
	}
}

func TestCompleteSkipsWhatItCannotExtend(t *testing.T) {
	for _, c := range []struct {
		prefix string
		opts   CompleteOptions
	}{
		{"", CompleteOptions{}},
		{"[43]", CompleteOptions{}},          // no multiplex allowed
		{"7", CompleteOptions{MaxHeight: 5}}, // the prefix is above the cap
		{"5 3", CompleteOptions{}},           // no siteswap
		{"3*", CompleteOptions{}},
		{"(3,", CompleteOptions{}}, // odd sync throw
		{"4x", CompleteOptions{}},  // mixed
		{"<3p|3p>", CompleteOptions{}},
		{"({", CompleteOptions{}},
	} {
		assert.Empty(t, Complete(c.prefix, c.opts), c.prefix)
	}
	assert.NotContains(t, Complete("3", CompleteOptions{}), "33", "a repeat of 3")
}

func TestCompleteStaysWithinBudget(t *testing.T) {
	got := Complete("o", CompleteOptions{MaxHeight: MaxThrowHeight, Multiplex: 4, Limit: 1000})
	assert.LessOrEqual(t, len(got), 1000)
}
