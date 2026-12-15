package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestPassingInterface(t *testing.T) {
	for _, tc := range []struct{ pattern, want, normalized string }{
		{"7", "p", "p"},
		{"6", "s", "s"},
		{"966", "pss", "pss"}, // 3-count
		{"975", "ppp", "ppp"}, // Holy Grail
		{"744", "ssp", "pss"},
		{"77862", "spssp", "pspss"}, // why not
		{"86277", "pssps", "pspss"}, // the same, rotated
	} {
		t.Run(tc.pattern, func(t *testing.T) {
			s := must.OK(NewVanilla(tc.pattern))(t)
			got := must.OK(s.PassingInterface())(t)
			assert.Equal(t, tc.want, got.String())
			assert.Equal(t, tc.normalized, got.Normalize().String())
		})
	}
}

func TestInfoPassingInterface(t *testing.T) {
	assert.Equal(t, "pspss", must.OK(New("86277"))(t).PassingInterface, "least rotation")
	assert.Empty(t, must.OK(New("86"))(t).PassingInterface, "an even period has none")
	assert.Empty(t, must.OK(New("(4,2x)(2x,4)"))(t).PassingInterface, "nor a sync pattern")
}

func TestPassingInterfaceEvenPeriod(t *testing.T) {
	_, err := must.OK(NewVanilla("86"))(t).PassingInterface()
	require.ErrorIs(t, err, ErrEvenFourHandedPeriod)
	assert.False(t, must.OK(NewVanilla("86"))(t).MatchesInterface(PassingInterface{InterfaceAny, InterfaceAny}))
}

func TestParsePassingInterface(t *testing.T) {
	got := must.OK(ParsePassingInterface("P s ?"))(t)
	assert.Equal(t, PassingInterface{InterfacePass, InterfaceSelf, InterfaceAny}, got)
	assert.Equal(t, "ps?", got.String())

	for _, bad := range []string{"", "  ", "ps", "psx", "pss1"} {
		_, err := ParsePassingInterface(bad)
		require.Error(t, err, "%q", bad)
	}
	_, err := ParsePassingInterface("psss")
	require.ErrorIs(t, err, ErrEvenFourHandedPeriod)
}

func TestPassingInterfaceMatches(t *testing.T) {
	pss := must.OK(ParsePassingInterface("pss"))(t)
	for _, tc := range []struct {
		want string
		ok   bool
	}{
		{"pss", true},
		{"ssp", true}, // a rotation
		{"s?p", true},
		{"???", true},
		{"ppp", false},
		{"pp?", false},
		{"sss", false},
	} {
		want := must.OK(ParsePassingInterface(tc.want))(t)
		assert.Equal(t, tc.ok, want.Matches(pss), "%s against pss", tc.want)
	}
	assert.False(t, pss.Matches(must.OK(ParsePassingInterface("pssss"))(t)), "another length never matches")
}

// TestGeneratePassingInterfaceEquivalence checks the pruned search against
// generating everything and keeping what matches, over the interfaces of
// short periods, open beats included.
func TestGeneratePassingInterfaceEquivalence(t *testing.T) {
	for _, iface := range []string{"p", "s", "?", "pss", "ppp", "ps?", "?s?", "pspss", "ppsss", "p???s", "?????", "psspsss"} {
		pi := must.OK(ParsePassingInterface(iface))(t)
		period := uint(len(pi))
		for props := uint(1); props <= 7; props++ {
			allowed := heightsUpTo(Height(min(2*props+3, 11)))
			var want []*VanillaSiteswap
			for _, s := range generate(props, period, allowed, nil) {
				if s.MatchesInterface(pi) {
					want = append(want, s)
				}
			}
			gen := NewGenerator(int(props), int(period), 0).WithHeights(allowed).WithPassingInterface(pi)
			got := must.OK(gen.Generate())(t)
			assert.Equal(t, sortedNotations(want), sortedNotations(got), "%s with %d props", iface, props)

			var streamed []*VanillaSiteswap
			must.OK(gen.WithPatternFunc(func(s *VanillaSiteswap) bool {
				streamed = append(streamed, s)
				return true
			}).Generate())(t)
			assert.Equal(t, sortedNotations(want), sortedNotations(streamed), "streamed %s with %d props", iface, props)

			var monorbs []*VanillaSiteswap
			for _, s := range generateMonorbs(props, period, allowed, nil) {
				if s.MatchesInterface(pi) {
					monorbs = append(monorbs, s)
				}
			}
			gotMonorbs := must.OK(gen.WithSingleOrbit().Generate())(t)
			assert.Equal(t, sortedNotations(monorbs), sortedNotations(gotMonorbs), "single-orbit %s with %d props", iface, props)
		}
	}
}

func TestGeneratePassingInterfaceFindsTheThreeCount(t *testing.T) {
	pss := must.OK(ParsePassingInterface("pss"))(t)
	got := must.OK(NewGenerator(7, 3, 9).WithPassingInterface(pss).Generate())(t)
	assert.Contains(t, sortedNotations(got), "966")
	assert.NotContains(t, sortedNotations(got), "975")
}

func TestGeneratePassingInterfaceNeedsItsPeriod(t *testing.T) {
	pss := must.OK(ParsePassingInterface("pss"))(t)
	_, err := NewGenerator(7, 5, 9).WithPassingInterface(pss).Generate()
	require.Error(t, err)
	_, err = NewGenerator(7, 3, 9).WithPeriodRange(1, 3).WithPassingInterface(pss).Generate()
	require.Error(t, err)
}
