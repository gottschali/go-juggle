package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

// Patterns other tests spell out too, named once here.
const (
	guessSyncFountain4 = "(4,4)"
	guessBox           = "(4,2x)(2x,4)"
	guessHalfShower5   = "5 ball half shower"
)

func TestGuessFromName(t *testing.T) {
	for _, tc := range []struct{ name, want string }{
		// Written-out patterns win, if they take the name's prop count.
		{"5 ball 744", "744"},
		{"5 ball (6x,4)*", "(6x,4)*"},
		{"4 ball 53 half shower", "53"},
		{"441 shower", "441"},
		{"531", "531"},
		{"3 ball 744", ""}, // 744 takes 5
		// Named families.
		{"5 ball cascade", "5"},
		{"9 ball cascade", "9"},
		{"4 ball async fountain", "4"},
		{"8 ball async fountain", "8"},
		{"4 ball sync fountain", guessSyncFountain4},
		{"4 ball shower", "71"},
		{"4b Shower", "71"},
		{"5 ball shower", "91"},
		{guessHalfShower5, "73"},
		// "5 half shower" is no cascade: the 5 is skipped, the family matched.
		{"5 ball 5 half shower", "73"},
		{"3 ball 1 hand async fountain", "60"},
		{"4 balls in one hand", "80"},
		{"3 ball box", guessBox},
		{"6 ball high-low fountain", "8844"},
		// Nothing to go on.
		{"Mills Mess", ""},
		{"Two-count passing", ""},
		{"3 ball Mills Mess", ""},
		{"", ""},
	} {
		got := GuessFromName(tc.name)
		assert.Equal(t, tc.want, got, "GuessFromName(%q) = %q, want %q", tc.name, got, tc.want)
	}
}
