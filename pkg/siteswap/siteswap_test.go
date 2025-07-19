package siteswap_test

import (
	"encoding/csv"
	"os"
	"path/filepath"
	"testing"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestSiteswapValidation(t *testing.T) {
	cases := []struct {
		input string
		valid bool
	}{
		{"3a", false},     // average
		{"a3", false},     // average
		{"54", false},     // average / collision
		{"543", false},    // collision
		{"332", false},    // average / collision
		{"3324", false},   // collision
		{"(3,2x)", false}, // average
		// {"(4,4x)", true},       // TODO: sync validation
		// {"<(4,4)|2|1>", false}, // TODO: passing validation
		// {"<(4,4)|3>", false},   // TODO: passing validation
		{"", false},         // empty input
		{"(3,3)", true},     // sync pattern
		{"[33]33", true},    // multiplex
		{"[33]3", false},    // multiplex
		{"(4x,4)", true},    // sync with cross
		{"(4p,4)", false},   // pass in non-passing
		{"(4,4p)", false},   // pass in non-passing
		{"<3|3>", true},     // passing pattern
		{"<3|3|3>", true},   // passing with 3 jugglers
		{"<3|3|3|3>", true}, // passing with 4 jugglers
		{"(b,b)", true},     // sync with throw height 11
		{"(o,o)", true},     // sync with max allowed throw height
		{"(p,p)", false},    // throw height above max
	}

	for _, tc := range cases {
		t.Run(tc.input, func(t *testing.T) {
			result, err := siteswap.New(tc.input)
			if tc.valid && err != nil {
				t.Errorf("expected valid for %q, got error: %v", tc.input, err)
			}
			if !tc.valid && err == nil {
				t.Errorf("expected invalid for %q, got no error", tc.input)
			}
			if tc.valid && result != nil && result.String() != tc.input {
				t.Errorf("expected normalized string %q, got %q", tc.input, result.String())
			}
		})
	}
}
func TestParsingSuite(t *testing.T) {
	files, err := filepath.Glob("testdata/*.csv")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		t.Run(file, func(t *testing.T) {
			f, err := os.Open(file)
			if err != nil {
				t.Fatalf("failed to read file %s: %v", file, err)
			}
			defer func() {
				err := f.Close()
				if err != nil {
					t.Errorf("failed to close file %s: %v", file, err)
				}
			}()
			reader := csv.NewReader(f)
			reader.Comma = ';'
			reader.Comment = '#'
			for {
				record, err := reader.Read()
				if record == nil {
					break
				}
				if err != nil {
					t.Errorf("failed to read record from %s: %v", file, err)
				}
				if len(record) < 1 {
					t.Errorf("record in %v has not enough fields: %v", file, record)
					continue
				}
				siteSwapInput := record[0]
				result, err := siteswap.New(siteSwapInput)
				line, _ := reader.FieldPos(0)
				if err != nil {
					t.Errorf("%v:%v failed to parse input %s: %v", file, line, siteSwapInput, err)
					continue
				}
				if result.String() != siteSwapInput {
					t.Errorf("%v:%v expected %s, got %s", file, line, siteSwapInput, result.String())
				}
			}
		})
	}
}
