package siteswap

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

// sprungExamples are async patterns and their sprung versions, from the
// Juggling Wiki's list of sprung patterns. An async pattern of odd period
// takes a star, an even one is written out. filler is the throw made in
// place of the 2x: the wiki's "variations".
var sprungExamples = []struct {
	filler        Height
	async, sprung string
}{
	{2, "2", "(4,2x)*"},
	{2, "3", "(6x,2x)*"},
	{2, "4", "(8,2x)*"},
	{2, "5", "(ax,2x)*"},
	{2, "6", "(c,2x)*"},
	{2, "31", "(6x,2x)(2x,2x)"},
	{2, "42", "(8,2x)(2x,4)"},
	{2, "312", "(6x,2x)(2x,2x)(4,2x)*"},
	{2, "330", "(6x,2x)(2x,6x)(0,2x)*"}, // a gap keeps its 2x
	{2, "411", "(8,2x)(2x,2x)(2x,2x)*"},
	{2, "423", "(8,2x)(2x,4)(6x,2x)*"},
	{2, "441", "(8,2x)(2x,8)(2x,2x)*"},
	{2, "522", "(ax,2x)(2x,4)(4,2x)*"},
	{2, "531", "(ax,2x)(2x,6x)(2x,2x)*"},
	{2, "534", "(ax,2x)(2x,6x)(8,2x)*"},
	{2, "552", "(ax,2x)(2x,ax)(4,2x)*"},
	{2, "633", "(c,2x)(2x,6x)(6x,2x)*"},
	{2, "645", "(c,2x)(2x,8)(ax,2x)*"},
	{2, "663", "(c,2x)(2x,c)(6x,2x)*"},
	{2, "5511", "(ax,2x)(2x,ax)(2x,2x)(2x,2x)"},
	{2, "6622", "(c,2x)(2x,c)(4,2x)(2x,4)"},

	// the filler 4: two props more than the original
	{4, "3", "(6x,4)*"},
	{4, "4", "(8,4)*"},
	{4, "5", "(ax,4)*"},
	{4, "31", "(6x,4)(4,2x)"},
	{4, "42", "(8,4)(4,4)"},
	{4, "312", "(6x,4)(4,2x)(4,4)*"},
	{4, "330", "(6x,4)(4,6x)(0,4)*"},
	{4, "411", "(8,4)(4,2x)(2x,4)*"},
	{4, "423", "(8,4)(4,4)(6x,4)*"},
	{4, "441", "(8,4)(4,8)(2x,4)*"},
	{4, "522", "(ax,4)(4,4)(4,4)*"},
	{4, "531", "(ax,4)(4,6x)(2x,4)*"},
	{4, "534", "(ax,4)(4,6x)(8,4)*"},
	{4, "552", "(ax,4)(4,ax)(4,4)*"},
	{4, "5511", "(ax,4)(4,ax)(2x,4)(4,2x)"},

	// the filler 6x: three more
	{6, "4", "(8,6x)*"},
	{6, "31", "(6x,6x)(6x,2x)"},
	{6, "42", "(8,6x)(6x,4)"},
	{6, "312", "(6x,6x)(6x,2x)(4,6x)*"},
	{6, "330", "(6x,6x)(6x,6x)(0,6x)*"},
	{6, "411", "(8,6x)(6x,2x)(2x,6x)*"},
	{6, "423", "(8,6x)(6x,4)(6x,6x)*"},
	{6, "534", "(ax,6x)(6x,6x)(8,6x)*"},
	{6, "552", "(ax,6x)(6x,ax)(4,6x)*"},
}

func name(f Height, notation string) string {
	return fmt.Sprintf("%s filler %d", notation, f)
}

func TestSprung(t *testing.T) {
	for _, tt := range sprungExamples {
		t.Run(name(tt.filler, tt.async), func(t *testing.T) {
			got := must.OK(Sprung(tt.async, tt.filler))(t)
			assert.Equal(t, tt.sprung, got.Notation)
			assert.True(t, got.Valid, got.Error)
			assert.True(t, got.Flags.Sync)

			// the extra props are the ones thrown back and forth along the bottom
			orig := must.OK(New(tt.async))(t)
			assert.Equal(t, orig.Props+int(tt.filler)/2, got.Props)

			// and the notation reads back as the same pattern
			back := must.OK(New(got.Notation))(t)
			assert.Equal(t, got.Normalized, back.Normalized)
		})
	}
}

func TestSprungRepeatsAndRotations(t *testing.T) {
	// a repeated pattern sprung is the shorter one sprung
	rep := must.OK(Sprung("423423", DefaultSprungFiller))(t)
	one := must.OK(Sprung("423", DefaultSprungFiller))(t)
	assert.Equal(t, one.Normalized, rep.Normalized)
	// a rotation keeps the props
	for _, rot := range []string{"234", "342"} {
		got := must.OK(Sprung(rot, DefaultSprungFiller))(t)
		assert.Equal(t, one.Props, got.Props, rot)
	}
}

func TestSprungErrors(t *testing.T) {
	for _, notation := range []string{
		"",
		"32",          // not a siteswap
		"[43]1",       // multiplex
		"(4,2x)*",     // already sync
		"<3p|3p>",     // passing
		"({4,4},{4})", // polyrhythm
		"4.5p 3 3",    // Prechac
	} {
		t.Run(notation, func(t *testing.T) {
			_, err := Sprung(notation, DefaultSprungFiller)
			require.Error(t, err)
		})
	}
}

// A filler lands in the next free hand only if it is even and crosses when
// half of it is odd; none of the rest makes a pattern.
func TestSprungFillerErrors(t *testing.T) {
	for _, filler := range []Height{0, 1, 3, 5, 7} {
		t.Run(fmt.Sprint(filler), func(t *testing.T) {
			_, err := Sprung("423", filler)
			require.Error(t, err)
			_, err = Desprung("(8,2x)(2x,4)(6x,2x)*", filler)
			require.Error(t, err)
		})
	}
}

// Every filler that is allowed makes a valid pattern, however high.
func TestSprungFillers(t *testing.T) {
	for filler := Height(2); filler <= MaxThrowHeight; filler += 2 {
		t.Run(fmt.Sprint(filler), func(t *testing.T) {
			got := must.OK(Sprung("423", filler))(t)
			assert.True(t, got.Valid, got.Error)
			assert.Equal(t, 3+int(filler)/2, got.Props)
			back := must.OK(Desprung(got.Notation, filler))(t)
			assert.Equal(t, "423", back.Notation)
		})
	}
}

func TestDesprung(t *testing.T) {
	for _, tt := range sprungExamples {
		t.Run(name(tt.filler, tt.sprung), func(t *testing.T) {
			got := must.OK(Desprung(tt.sprung, tt.filler))(t)
			assert.Equal(t, tt.async, got.Notation)
			assert.True(t, got.Valid, got.Error)
			assert.False(t, got.Flags.Sync)
		})
	}
}

func TestDesprungForms(t *testing.T) {
	for _, tt := range []struct {
		name, sprung, want string
		filler             Height
	}{
		// the star spelled out is the same pattern
		{"expanded", "(8,2x)(2x,4)(6x,2x)(2x,8)(4,2x)(2x,6x)", "423", 2},
		// the 2x may start on the left: the pattern begun a throw later
		{"rotated", "(2x,4)(6x,2x)(2x,8)*", "234", 2},
		// every throw is the filler: the fountain, whichever hand is read
		{"fountain", "(4,4)*", "2", 4},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := must.OK(Desprung(tt.sprung, tt.filler))(t)
			assert.Equal(t, tt.want, got.Notation)
		})
	}
}

func TestDesprungErrors(t *testing.T) {
	for _, tt := range []struct {
		notation string
		filler   Height
	}{
		{"", 2},
		{"423", 2},                // async
		{"(4,4)*", 2},             // sync, but no sprung prop
		{"(6x,4)*", 2},            // the filler is 4, not 2x
		{"(8,2x)(2x,4)(6,2x)", 2}, // the 6 should cross, as a doubled odd throw does
		{"(4,2x)(4,2x)", 2},       // the throws are not alternately on the two hands
		{"(5x,2x)(2x,4)", 2},      // an odd throw is not a doubled one
		{"[43]1", 2},              // multiplex
		{"<3p|3p>", 2},            // passing
	} {
		t.Run(name(tt.filler, tt.notation), func(t *testing.T) {
			_, err := Desprung(tt.notation, tt.filler)
			require.Error(t, err)
		})
	}
}
