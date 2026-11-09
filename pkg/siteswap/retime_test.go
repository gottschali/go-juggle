package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestRetime(t *testing.T) {
	for _, tt := range []struct {
		notation string
		rhythm   Polyrhythm
		want     string // among the results
		count    int
	}{
		// the proposal's way of finding polyrhythms: drop the 0, re-time to 4:3
		{"(6x,2x)(4,6x)(4x,0)(6,4)", Polyrhythm{4, 3}, "({5¹⁄₃x,4,4x,6},{2x,5¹⁄₃x,5¹⁄₃})", 7},
		// a polyrhythm in sync notation comes back as itself
		{"(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)", Polyrhythm{3, 2}, "({4,4,4},{6,6})", 1},
		{"(4,4)(4,0)", Polyrhythm{2, 1}, "({4,4},{4})", 1},
		{"(4,4)(4,0)", Polyrhythm{4, 2}, "({4,4},{4})", 1}, // reduced
	} {
		t.Run(tt.notation, func(t *testing.T) {
			got := must.OK(Retime(tt.notation, tt.rhythm))(t)
			assert.Len(t, got, tt.count)
			assert.Contains(t, notations(got), tt.want)
			props := must.OK(New(tt.notation))(t).Props
			for _, s := range got {
				assert.True(t, s.Flags.Polyrhythm, s.Notation)
				assert.Equal(t, props, s.Props, "%s keeps the props", s.Notation)
				back := must.OK(New(s.Notation))(t)
				assert.Equal(t, s.Normalized, back.Normalized, "%s reads back", s.Notation)
			}
		})
	}
}

func TestRetimeRejects(t *testing.T) {
	for notation, want := range map[string]string{
		"(4,4)":                    "both hands throw once a period",
		"501":                      "both hands throw twice a period",
		"(6x,2x)(4,6x)(4x,0)(6,4)": "which is not 3:2",
		"({4,4,4},{6,6})":          "is a polyrhythm already",
		"<3|3>":                    "only one juggler's patterns",
		"[33]33":                   "multiplex patterns are not re-timed",
	} {
		_, err := Retime(notation, Polyrhythm{3, 2})
		if assert.Error(t, err, notation) {
			assert.Contains(t, err.Error(), want, notation)
		}
	}
	_, err := Retime("(4,4)(4,0)", Polyrhythm{2, 2})
	require.Error(t, err)
}
