package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestVanillaPrechac(t *testing.T) {
	for _, tc := range []struct {
		pattern  string
		jugglers int
		want     string
	}{
		{"966", 2, "4.5p 3 3"},             // 3-count
		{"975", 2, "4.5p 2.5p 3.5p"},       // Holy Grail
		{"7", 2, "3.5p"},                   // ultimates
		{"96677", 2, "4.5p 3 3.5p 3 3.5p"}, // PrechacThis's own example
		{"75", 3, "3: 2¹⁄₃p2 1²⁄₃p1"},      // three jugglers
		{"a", 3, "3: 3¹⁄₃p1"},
		{"9", 3, "3: 3"},
	} {
		t.Run(tc.pattern, func(t *testing.T) {
			s := must.OK(NewVanilla(tc.pattern))(t)
			p := must.OK(s.Prechac(tc.jugglers))(t)
			assert.Equal(t, tc.want, p.String())
			back := must.OK(p.Siteswap())(t)
			assert.Equal(t, tc.pattern, back.Notation, "back to the siteswap")
		})
	}
}

func TestVanillaPrechacSharedFactor(t *testing.T) {
	_, err := must.OK(NewVanilla("86"))(t).Prechac(2)
	require.Error(t, err)
	_, err = must.OK(NewVanilla("3"))(t).Prechac(1)
	require.Error(t, err)
}

func TestInfoPrechac(t *testing.T) {
	assert.Equal(t, "4.5p 3 3", must.OK(New("966"))(t).Prechac)
	assert.Equal(t, "3 3 4.5p", must.OK(New("696"))(t).Prechac, "as written, not rotated")
	assert.Empty(t, must.OK(New("86"))(t).Prechac, "an even period has none")
	assert.Empty(t, must.OK(New("(4,2x)(2x,4)"))(t).Prechac, "nor a sync pattern")
}

func TestParsePrechac(t *testing.T) {
	for _, tc := range []struct {
		input    string
		jugglers int
		want     string // the pattern written back
		siteswap string
	}{
		{"4.5p 3 3", 2, "4.5p 3 3", "966"},
		{"4.5P,3,3", 2, "4.5p 3 3", "966"},
		{"[p(4.5,1,7),p(3,0,3),p(3.5,1,6),p(3,0,3),p(3.5,1,6)]", 2, "4.5p 3 3.5p 3 3.5p", "96677"},
		{"[ p(4.5, 1, 7), p(3, 0, 3), p(3, 0, 3) ]", 2, "4.5p 3 3", "966"},
		{"7/3p2 5/3p1", 3, "3: 2¹⁄₃p2 1²⁄₃p1", "75"},
		{"2¹⁄₃p₂ 1²⁄₃p₁", 3, "3: 2¹⁄₃p2 1²⁄₃p1", "75"},
		{"3: 7/3p2 5/3p1", 2, "3: 2¹⁄₃p2 1²⁄₃p1", "75"}, // the prefix counts
		{"4¹⁄₂p 3 3", 2, "4.5p 3 3", "966"},
		{"2.3p2 1.7p1", 3, "3: 2¹⁄₃p2 1²⁄₃p1", "75"}, // rounded
		{"2.33p2 1.67p1", 3, "3: 2¹⁄₃p2 1²⁄₃p1", "75"},
		// the jugglers throw together, the second a beat behind
		{"4p 3", 2, "4p 3", "<4p3|34p>"},
		// two beats behind, which repeating every two is no delay at all
		{"3p 3 3p 3", 2, "3p 3 3p 3", "<3p33p3|3p33p3>"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			p := must.OK(ParsePrechac(tc.input, tc.jugglers))(t)
			assert.Equal(t, tc.want, p.String())
			s := must.OK(p.Siteswap())(t)
			assert.Equal(t, tc.siteswap, s.Notation)
		})
	}
}

func TestParsePrechacInvalid(t *testing.T) {
	for name, tc := range map[string]struct {
		input    string
		jugglers int
	}{
		"empty":                 {"", 2},
		"one juggler":           {"3", 1},
		"not a throw":           {"3 x", 2},
		"pass lands off a beat": {"4p 3 3", 2},
		"self lands off a beat": {"4.5 3 3", 2},
		"not a multiple":        {"4.4p 3 3", 2},
		"cut short":             {"2.3p2 1.6p1", 3},
		"too many jugglers":     {"11: 3", 2},
		"two land together":     {"5.5p 3 3", 2},
		"index too big":         {"3p3 3", 3},
		"bad PrechacThis throw": {"[p(4.5,1)]", 2},
		"zero denominator":      {"3/0", 2},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := ParsePrechac(tc.input, tc.jugglers)
			require.Error(t, err)
		})
	}
}

func TestPrechacBetweenBeats(t *testing.T) {
	// four jugglers, period 2: two pairs, half a beat apart
	_, err := must.OK(ParsePrechac("1.5p1 1.5p1", 4))(t).Siteswap()
	require.ErrorIs(t, err, ErrPrechacBetweenBeats)
}

// Jugglers throwing together write a pass two jugglers on by naming its
// catcher (ADR 0013), which the canonical form avoids where it can.
func TestPrechacPassPastTheNextJuggler(t *testing.T) {
	s := must.OK(must.OK(ParsePrechac("3p2 2 3", 3))(t).Siteswap())(t)
	assert.Equal(t, "<3pC23|33pA2|233pB>", s.Notation)
	assert.Equal(t, "<3p23|233p|33p2>", s.Normalized)
}

// A pass names its catcher by letter, A the first juggler (ADR 0013). The
// canonical form names the jugglers so as to name as few catchers as it can.
func TestNamedCatcher(t *testing.T) {
	for _, tc := range []struct{ notation, normalized string }{
		{"<3pB|3pA>", "<3p|3p>"},
		{"<3pC|3pA|3pB>", "<3p|3p|3p>"}, // round the circle the other way
		{"<3pB|3pA|3>", "<3p|3pA|3>"},
		// the walking feed: A feeds B and C, who pass back to A
		{"<3pB33pC33pB3|3pA3333pA3|333pA333>", "<3p33p33pC3|3pA33pA333|33333p3>"},
		{"<(4pC,4)|(4,4)|(4pA,4)>", "<(4p,4)|(4pA,4)|(4,4)>"},
		// no pass to name: named round the circle only, as before ADR 0013
		{"<5|4|3>", "<5|4|3>"},
		{"<3|2|1>", "<3|2|1>"},
	} {
		t.Run(tc.notation, func(t *testing.T) {
			s := must.OK(New(tc.notation))(t)
			assert.True(t, s.Valid, s.Error)
			assert.Equal(t, tc.normalized, s.Normalized)
			assert.Equal(t, tc.normalized, must.OK(New(s.Normalized))(t).Normalized)
		})
	}
}

func TestNamedCatcherInvalid(t *testing.T) {
	for notation, want := range map[string]string{
		"<3pA|3>":         "juggler A passes to themself",
		"<3pC|3p>":        "there is no juggler C among 2",
		"<(4xC,4)|(4,4)>": "only a pass names its catcher",
		"<3pK|3p>":        "parse error",
	} {
		t.Run(notation, func(t *testing.T) {
			_, err := New(notation)
			require.ErrorContains(t, err, want)
		})
	}
}

// A passing pattern written from either juggler is one pattern: its
// canonical form is the same, higher throws and then passes first.
func TestPassingNormalizedFromEitherJuggler(t *testing.T) {
	for _, tc := range []struct{ notation, normalized string }{
		{"<4p3|34p>", "<4p3|34p>"},
		{"<34p|4p3>", "<4p3|34p>"},
		{"<3p3|3p3>", "<3p3|3p3>"},
		{"<33p|33p>", "<3p3|3p3>"},
		{"<3p|3p>", "<3p|3p>"},
	} {
		t.Run(tc.notation, func(t *testing.T) {
			assert.Equal(t, tc.normalized, must.OK(New(tc.notation))(t).Normalized)
		})
	}
}

// New reads Prechac notation like any other (ADR 0012).
func TestNewPrechac(t *testing.T) {
	for _, tc := range []struct {
		notation, normalized, asSiteswap string
		jugglers, props                  int
	}{
		{"4.5p 3 3", "4.5p 3 3", "966", 2, 7},
		{"3 4.5p 3", "4.5p 3 3", "966", 2, 7}, // another rotation
		{"[p(4.5,1,7),p(3,0,3),p(3,0,3)]", "4.5p 3 3", "966", 2, 7},
		{"2: 4.5p 3 3", "4.5p 3 3", "966", 2, 7},
		{"4p 3", "<4p3|34p>", "<4p3|34p>", 2, 7}, // throwing together
		{"4: 1.5p1 1.5p1", "4: 1.5p1 1.5p1", "", 4, 6},
	} {
		t.Run(tc.notation, func(t *testing.T) {
			s := must.OK(New(tc.notation))(t)
			assert.True(t, s.Valid)
			assert.True(t, s.Flags.Prechac)
			assert.True(t, s.Flags.Passing)
			assert.Equal(t, tc.normalized, s.Normalized)
			assert.Equal(t, tc.asSiteswap, s.AsSiteswap)
			assert.Equal(t, tc.jugglers, s.Jugglers)
			assert.Equal(t, tc.props, s.Props)
		})
	}
	assert.Equal(t, []string{"double pass", "self", "self"}, must.OK(New("4.5p 3 3"))(t).PrechacWords)
	assert.Equal(t, []string{"double pass", "self", "self"}, must.OK(New("966"))(t).PrechacWords)
	assert.Empty(t, must.OK(New("4: 1.5p1 1.5p1"))(t).PrechacWords)
}

func TestNewPrechacNotGuessed(t *testing.T) {
	for _, notation := range []string{"5 3 1", "4.4p 3 3", "3p"} {
		_, err := New(notation)
		require.Error(t, err, notation)
	}
	assert.False(t, must.OK(New("531"))(t).Flags.Prechac)
	assert.False(t, must.OK(New("<3p|3p>"))(t).Flags.Prechac)
	assert.False(t, must.OK(New("[43]14"))(t).Flags.Prechac)
}
