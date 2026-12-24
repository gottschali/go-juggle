package siteswap

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/gottschali/go-juggle/internal/must"
)

func TestParseThrow(t *testing.T) {
	tests := []struct {
		input   string
		want    Height
		wantErr bool
	}{
		{"", invalidHeight, true},
		{"-", invalidHeight, true},
		{"-3", invalidHeight, true},
		{"0", 0, false},
		{"1", 1, false},
		{"9", 9, false},
		{"10", invalidHeight, true},
		{"a", 10, false},
		{"o", 24, false},
		{"p", invalidHeight, true},
		{"x", invalidHeight, true},
		{"z", invalidHeight, true},
		{"A", invalidHeight, true},
		{"Z", invalidHeight, true},
	}
	for _, tt := range tests {
		t.Run(tt.input, func(t *testing.T) {
			got, err := ParseHeight(tt.input)
			if (err != nil) != tt.wantErr {
				t.Errorf("ParseThrow() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestParseSimple(t *testing.T) {
	tt := []struct {
		input     string
		parserErr bool
	}{
		{"", true},
		{"3", false},
		{"531", false},
		{"501", false},
		{"123456789", false},
		{"a", false},
		{"A", true},
		{"3X", true},
		{"3abo", false},
		{"#", true},
		{" ", true},
		{"4x", true}, // x is for sync throws
		{"(6,4)", false},
		{"(6,4)5", true},
		{"5(6,4)", true},
		{"(4,2x)(2x,4)", false},
		{"(4, 2x)(2x, 4)", false},
		{"(4,2x)*", false},
		{"(4,2x)*(2x,4)", true},
		{"(4,,2x)*", true},
		{"3*", false},
		{"*", true},
		{",", true},
		{"(4,2x", true},
		{"4,2x", true}, // an async list (ADR 0007), but x is for sync throws
		{"4,2x)", true},
		{"()", true},
		{"(4,4)(4x,4x)", false},
		{"[333]33", false},
		{"3[333]3", false},
		{"33[333]", false},
		{"[333]", false},
		{"[33]", false},
		{"[ 33]", false},
		{"[ 33 ]", false},
		{"[3 ]", true},
		{"[33]33", false},
		{"[33][33]3", false},
		{"4[43]1", false},
		{"[32]", false},
		{"([44],[44])(4,0)", false},
		{"[3", true},
		{"3]", true},
		{"[]", true},
		{"[3,3,3]", false}, // a multiplex with commas (ADR 0007)
		{"[3,[3],3]", true},
		{"<", true},
		{">", true},
		{"<>", true},
		{"<3>", true},
		{"<3,3>", true},
		{"<3,<3>", true},
		{"<<3>,3>", true},
		{"<<3|3>>,3>", true},
		{"<3||3>", true},
		{"<3|3>", false},
		{"<3|3|3>", false},
		{"<3p|3p|3p>", false},
		{"3p", false},
		{"p", true},
		{"3a", false},
		{"a3", false},
		{"54", false},
		{"543", false},
		{"332", false},
		{"3324", false},
		{"(3,2x)", false},
		{"441", false},
		{"<5|4|3>", false},
		{"<5|4|3>", false},
		{"<3|2|1>", false},
	}
	for _, tc := range tt {
		t.Run("parse: "+tc.input, func(t *testing.T) {
			result, err := parse(tc.input)
			ok := err == nil
			assert.NotEqual(t, tc.parserErr, ok, "%v expects error %v, got err %v", result, tc.parserErr, err)
		})
	}
}

// Heights above the letters (ADR 0007): several digits where the notation
// separates the throws, written back with letters while they suffice.
func TestLongHeights(t *testing.T) {
	for _, tt := range []struct {
		notation   string
		props      int
		normalized string
	}{
		{"11,2,2", 5, "b22"},
		{"b,2,2", 5, "b22"},
		{"5,1", 3, "51"},
		{"(10x,2x)", 6, "(ax,2x)"},
		{"25,", 25, "25,"},
		{"70,1,1", 24, "70,1,1"},
		{"[26,2]", 28, "[26,2]"},
		{"(26x,0)(0,26x)(2x,0)*", 9, "(26x,0)(0,2x)(26x,0)*"},
		// the same seen from the second juggler, two beats on: higher throws first
		{"<26,2,2|2,2,26>", 20, "<26,2,2|2,26,2>"},
	} {
		t.Run(tt.notation, func(t *testing.T) {
			ss := must.OK(New(tt.notation))(t)
			assert.Equal(t, tt.props, ss.Props)
			assert.Equal(t, tt.normalized, ss.Normalized)
			back := must.OK(New(ss.Normalized))(t)
			assert.Equal(t, tt.normalized, back.Normalized, "reads its own canonical form back")
		})
	}
	for _, notation := range []string{"1000,", "05,1", "11,,1", "[11 3]"} {
		_, err := New(notation)
		assert.Error(t, err, notation)
	}
}

// A passer with a shorter period repeats it, #108: <3p|3p3p> is not
// <3p0|3p3p>.
func TestPassingDifferentPeriods(t *testing.T) {
	for _, tt := range []struct {
		notation string
		period   int
		rows     [][]string
	}{
		{"<3p|3p3p>", 2, [][]string{{"3B", "3B"}, {"3A", "3A"}}},
		{"<3p3p|3p>", 2, [][]string{{"3B", "3B"}, {"3A", "3A"}}},
		// sync: the one-beat juggler repeats as well
		{"<(4xp,2x)|(4xp,2x)(4xp,2x)>", 2, nil},
		// several groups: each juggler repeats its own period
		{"<3p|3p3p><3p|3p3p>", 2, nil},
	} {
		t.Run(tt.notation, func(t *testing.T) {
			ss := must.OK(New(tt.notation))(t)
			assert.Equal(t, tt.period, ss.Period)
			if tt.rows != nil {
				assert.Equal(t, tt.rows, ss.Rows)
			}
		})
	}
}
