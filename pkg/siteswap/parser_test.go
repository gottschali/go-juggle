package siteswap

import (
	"testing"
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
			if got != tt.want {
				t.Errorf("ParseThrow() = %v, want %v", got, tt.want)
			}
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
			if ok == tc.parserErr {
				t.Errorf("%v expects error %v, got err %v", result, tc.parserErr, err)
			}
		})
	}
}
