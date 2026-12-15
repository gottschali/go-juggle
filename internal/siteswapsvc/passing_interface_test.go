package siteswapsvc

import (
	"context"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// matching keeps the notations of the results whose interface pi matches.
func matching(t *testing.T, res *GenerateResult, pi siteswap.PassingInterface) []string {
	t.Helper()
	var out []string
	for _, ss := range res.Siteswaps {
		if must.OK(siteswap.NewVanilla(ss.Notation))(t).MatchesInterface(pi) {
			out = append(out, ss.Notation)
		}
	}
	return out
}

func notations(res *GenerateResult) []string {
	out := make([]string, len(res.Siteswaps))
	for i, ss := range res.Siteswaps {
		out[i] = ss.Notation
	}
	return out
}

func TestGeneratePassingInterface(t *testing.T) {
	s := NewSiteswapService()
	for _, tc := range []struct{ iface, filter string }{
		{"pss", ""},
		{"p?s?s", ""},
		{"p?s??", "prime=only"},
		{"p????", "prime=only,excited=exclude"},
		{"p?s", "single_orbit=only"},
	} {
		t.Run(tc.iface+" "+tc.filter, func(t *testing.T) {
			pi := must.OK(siteswap.ParsePassingInterface(tc.iface))(t)
			base := GenerateParams{Props: "7", Height: "2-a", Period: strconv.Itoa(len(pi)), Filters: tc.filter}
			want := matching(t, must.OK(s.GeneratePatterns(base))(t), pi)
			require.NotEmpty(t, want)

			p := base
			p.Period = "" // the interface fills it in
			p.PassingInterface = tc.iface
			got := must.OK(s.GeneratePatterns(p))(t)
			assert.Equal(t, want, notations(got))
		})
	}
}

func TestGeneratePassingInterfaceFindsTheThreeCount(t *testing.T) {
	res := must.OK(NewSiteswapService().GeneratePatternsBounded(context.Background(), GenerateParams{
		Props: "7", Height: "2-9", PassingInterface: "PSS",
	}))(t)
	assert.Contains(t, notations(res), "966")
	assert.NotContains(t, notations(res), "975")
}

func TestGeneratePassingInterfaceInvalid(t *testing.T) {
	s := NewSiteswapService()
	for name, p := range map[string]GenerateParams{
		"even period":    {Props: "7", Height: "2-9", PassingInterface: "psss"},
		"unknown symbol": {Props: "7", Height: "2-9", PassingInterface: "pxs"},
		"other period":   {Props: "7", Height: "2-9", Period: "5", PassingInterface: "pss"},
		"period range":   {Props: "7", Height: "2-9", Period: "1-3", PassingInterface: "pss"},
		"sync":           {Props: "4", Height: "2-8", PassingInterface: "p", Filters: "sync=include"},
		"multiplex":      {Props: "4", Height: "2-8", PassingInterface: "pss", Multiplex: "2"},
		"polyrhythm":     {Props: "4", Height: "2-8", PassingInterface: "p", Rhythm: "3:2"},
		"no beats":       {Props: "7", Height: "2-9", PassingInterface: " "},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := s.GeneratePatterns(p)
			require.Error(t, err)
			_, err = s.GeneratePatternsBounded(context.Background(), p)
			require.Error(t, err)
		})
	}
}
