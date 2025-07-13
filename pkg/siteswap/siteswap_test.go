package siteswap_test

import (
	"encoding/csv"
	"os"
	"path/filepath"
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
		{"3X", true},
		{"3abo", true},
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
		{"3p", true},
		{"p", true},
		{"3a", true},
		{"a3", true},
		{"54", true},
		{"543", true},
		{"332", true},
		{"3324", true},
		{"(3,2x)", true},
		// TODO validate sync {"(4,4x)", true},
		{"441", false},
		{"<5|4|3>", false},
		{"<5|4|3>", false},
		{"<3|2|1>", false},
		// TODO validate passing {"<(4,4)|2|1>", false},
		// TODO validate passing {"<(4,4)|3>", false},
	}
	for _, tc := range tt {
		t.Run("parse: "+tc.input, func(t *testing.T) {
			result, err := siteswap.New(tc.input)
			ok := err == nil
			if ok == tc.parserErr {
				t.Errorf("%v expects error %v, got %v", result, tc.parserErr, !ok)
			}
		})
	}
}

// ParsingSuite reads test data from CSV files in the testdata directory of well known siteswap.
// 1. Check if parsing succeeds
// 2. Check if the string representation recovers the input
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
