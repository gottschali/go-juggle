package siteswap_test

import (
	"testing"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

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
		{"3a", false},
		{"3X", true},
		{"a3", false},
		{"3abo", false},
		{"#", true},
		{" ", true},
		{"4x", false},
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
		{"4,2x", true},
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
		{"[3,3,3]", true},
		{"[3,[3],3]", true},
	}
	for _, tc := range tt {
		t.Run("parse: "+tc.input, func(t *testing.T) {
			result, err := siteswap.New(tc.input)
			t.Log("parsing result:", result)
			ok := err == nil
			if ok == tc.parserErr {
				t.Errorf("expects parsing error %v, got %v", tc.parserErr, ok)
			}
		})
	}
}
