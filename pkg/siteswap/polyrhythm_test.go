package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// TestPolyrhythms checks polyrhythms read in every way they can be written,
// with what is known about them, and that each reads its canonical form
// back.
func TestPolyrhythms(t *testing.T) {
	for _, tt := range []struct {
		notation   string
		rhythm     Polyrhythm
		props      int
		period     int // in cycles
		maxHeight  Height
		prime      bool
		excited    bool
		normalized string
	}{
		{"({4,4,4},{6,6})", Polyrhythm{3, 2}, 4, 1, 6, true, false, "({4,4,4},{6,6})"},
		{"({444},{66})", Polyrhythm{3, 2}, 4, 1, 6, true, false, "({4,4,4},{6,6})"},
		{"({6,6},{4,4,4})", Polyrhythm{3, 2}, 4, 1, 6, true, false, "({4,4,4},{6,6})"},
		// 6:4 is 3:2 twice
		{"({4,4,4,4,4,4},{6,6,6,6})", Polyrhythm{3, 2}, 4, 2, 6, false, false, "({4,4,4},{6,6})"},
		{"({4,4,4,4},{16/3,16/3,16/3})", Polyrhythm{4, 3}, 4, 1, 6, true, false, "({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})"},
		{"({4,4,4,4},{5.3,5.3,5.3})", Polyrhythm{4, 3}, 4, 1, 6, true, false, "({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})"},
		{"({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})", Polyrhythm{4, 3}, 4, 1, 6, true, false, "({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})"},
		// the proposal's examples
		{"({4,4x,5x},{2x,3x})", Polyrhythm{3, 2}, 3, 1, 5, true, true, "({4,4x,5x},{2x,3x})"},
		{"({9x,6,2x},{ax,3x})", Polyrhythm{3, 2}, 5, 1, 10, true, false, "({9x,6,2x},{10x,3x})"},
		{"({5.3x,4,4x,6},{2x,5.3x,5.3})", Polyrhythm{4, 3}, 4, 1, 6, true, true, "({5¹⁄₃x,4,4x,6},{2x,5¹⁄₃x,5¹⁄₃})"},
		// a single throw a cycle, which ends in a comma when it takes digits
		{"({4,4},{8})", Polyrhythm{2, 1}, 4, 1, 8, true, false, "({4,4},{8})"},
		{"({6,6},{12,})", Polyrhythm{2, 1}, 6, 1, 12, true, true, "({6,6},{12,})"},
	} {
		t.Run(tt.notation, func(t *testing.T) {
			s := must.OK(New(tt.notation))(t)
			assert.True(t, s.Flags.Polyrhythm)
			assert.False(t, s.Flags.Sync)
			require.NotNil(t, s.Polyrhythm)
			assert.Equal(t, tt.rhythm, *s.Polyrhythm)
			assert.Equal(t, tt.props, s.Props)
			assert.Equal(t, tt.period, s.Period)
			assert.Equal(t, tt.maxHeight, s.MaxHeight)
			assert.Equal(t, tt.prime, s.IsPrime)
			assert.Equal(t, tt.excited, s.IsExcited)
			assert.Equal(t, tt.normalized, s.Normalized)
			assert.Equal(t, tt.notation, s.Notation, "keeps the notation as written")
			back := must.OK(New(s.Normalized))(t)
			assert.Equal(t, tt.normalized, back.Normalized, "reads its canonical form back")
		})
	}
}

// A polyrhythm written on the sync grid is the same pattern: the same
// props, primality and orbits.
func TestPolyrhythmsMatchSyncNotation(t *testing.T) {
	for poly, sync := range map[string]string{
		"({4,4,4},{6,6})":     "(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)",
		"({4,4x,5x},{2x,3x})": "(8,4x)(0,0)(8x,0)(0,6x)(ax,0)(0,0)",
		"({4,4,4,4},{5.3,5.3,5.3})": "(c,g)(0,0)(0,0)(c,0)(0,g)(0,0)" +
			"(c,0)(0,0)(0,g)(c,0)(0,0)(0,0)",
	} {
		p, s := must.OK(New(poly))(t), must.OK(New(sync))(t)
		assert.Equal(t, sync, p.SyncNotation, poly)
		assert.Equal(t, s.Props, p.Props, poly)
		assert.Equal(t, s.IsPrime, p.IsPrime, poly)
		assert.Len(t, p.SiteOrbits, len(s.SiteOrbits), poly)
	}
}

func TestPolyrhythmsAsterisk(t *testing.T) {
	// the fast hand changes sides every cycle
	starred := must.OK(New("({6,7,6x},{6,5})*"))(t)
	spelled := must.OK(New("({6,7,6x},{6,5})({6,5},{6,7,6x})"))(t)
	assert.Equal(t, "({6,7,6x},{6,5})*", starred.Normalized)
	assert.Equal(t, starred.Normalized, spelled.Normalized)
	assert.Equal(t, 2, starred.Period)
	assert.Equal(t, 5, starred.Props)
}

func TestPolyrhythmErrors(t *testing.T) {
	for notation, want := range map[string]string{
		"({4,4,4},{5.4,6})":                  "5.4 is no throw to the second hand in 3:2, where the nearest are 3 and 6",
		"({4,4,4},{6,6x})":                   "6 does not land on a beat of the first hand; the nearest that do are 5 and 7",
		"({4,4,4,4},{5,5,5})":                "5 does not land on a beat of the second hand",
		"({4,4,6},{6,6})":                    "at cycle 1, the first hand's throw 2: 0 caught, 1 thrown",
		"({4,4},{4,4})":                      "write it as a sync pattern",
		"({4,4,4},{6,6})({4,4,4,4},{6,6,6})": "cycle 2 is 4:3, but cycle 1 is 3:2",
		"({4,4,0x},{6,6})":                   "an empty hand, 0, does not cross",
		"<({4,4,4},{6,6})|({4,4,4},{6,6})>":  "polyrhythms are for one juggler",
		"({4,4,4},{6,6/0})":                  "invalid value",
	} {
		_, err := New(notation)
		if assert.Error(t, err, notation) {
			assert.Contains(t, err.Error(), want, notation)
		}
	}
}

// A sync pattern whose hands throw evenly at different rates is a
// polyrhythm, and says how it is written as one.
func TestSyncPatternsThatArePolyrhythms(t *testing.T) {
	for sync, want := range map[string]string{
		"(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)":                               "({4,4,4},{6,6})",
		"(c,8)(0,0)(0,8)(c,0)(0,8)(0,0)":                               "({4,4,4},{6,6})", // the hands the other way round
		"(0,c)(8,0)(0,0)(8,c)(0,0)(8,0)":                               "({4,4,4},{6,6})", // started elsewhere
		"(8,4x)(0,0)(8x,0)(0,6x)(ax,0)(0,0)":                           "({4,4x,5x},{2x,3x})",
		"(c,g)(0,0)(0,0)(c,0)(0,g)(0,0)(c,0)(0,0)(0,g)(c,0)(0,0)(0,0)": "({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃})",
		"(4,4)(4,0)": "({4,4},{4})", // 2:1
		// not polyrhythms: the hands at one rate, or one unevenly
		"(4,4)":                    "",
		"(6x,4)*":                  "",
		"(4,4)(4x,0)*":             "",
		"(6x,2x)(4,6x)(4x,0)(6,4)": "",
	} {
		s := must.OK(New(sync))(t)
		assert.Equal(t, want, s.PolyrhythmNotation, sync)
		if want != "" {
			assert.Equal(t, s.Props, must.OK(New(want))(t).Props, sync)
		}
	}
}
