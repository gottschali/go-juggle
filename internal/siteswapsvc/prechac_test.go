package siteswapsvc

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPrechac(t *testing.T) {
	s := NewSiteswapService()
	for _, tc := range []struct {
		pattern, prechac, siteswap string
		jugglers                   int
	}{
		{"966", "4.5p 3 3", "966", 2},
		{"4.5p 3 3", "4.5p 3 3", "966", 2},
		{"[p(4.5,1,7),p(3,0,3),p(3,0,3)]", "4.5p 3 3", "966", 2},
		{"4p 3", "4p 3", "<4p3|34p>", 2},
		{"75", "7/3p₂ 5/3p₁", "75", 3},
		// with spaces it is a Prechac pattern, selves of 9, 6 and 6, not 966
		{"9 6 6", "9 6 6", "icc", 2},
	} {
		t.Run(tc.pattern, func(t *testing.T) {
			res, err := s.Prechac(tc.pattern, tc.jugglers)
			require.NoError(t, err)
			assert.Equal(t, tc.prechac, res.Prechac)
			assert.Equal(t, tc.siteswap, res.Siteswap.Notation)
			assert.Equal(t, tc.jugglers, res.Jugglers)
		})
	}
}

func TestPrechacInvalid(t *testing.T) {
	s := NewSiteswapService()
	for name, tc := range map[string]struct {
		pattern  string
		jugglers int
	}{
		"one juggler":      {"966", 1},
		"too many":         {"966", 10},
		"even period":      {"86", 2},
		"not a pattern":    {"xyz", 2},
		"invalid siteswap": {"965", 2},
		"between beats":    {"1.5p1 1.5p1", 4},
		"lands off a beat": {"4p 3 3", 2},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := s.Prechac(tc.pattern, tc.jugglers)
			require.Error(t, err)
		})
	}
}
