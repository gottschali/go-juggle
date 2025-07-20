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

func vanillaStates(strs ...string) []siteswap.State {
	res := make([]siteswap.State, len(strs))
	for i, s := range strs {
		st, err := siteswap.NewVanillaState(s)
		if err != nil {
			panic(err)
		}
		res[i] = st
	}
	return res
}

func multiplexStates(states ...string) []siteswap.State {
	res := make([]siteswap.State, len(states))
	for i, s := range states {
		st, err := siteswap.NewMultiplexState(s)
		if err != nil {
			panic(err)
		}
		res[i] = st
	}
	return res
}

func TestValidSiteswaps(t *testing.T) {
	tests := []struct {
		input       string
		description string
		len         int
		jugglers    int
		props       int
		height      siteswap.Height
		period      int
		excited     bool
		prime       bool
		str         string
		states      []siteswap.State
	}{
		{
			input:       "3",
			description: "3 ball cascade",
			len:         1,
			jugglers:    1,
			props:       3,
			height:      3,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("111"),
		},
		{
			input:       "4",
			description: "4 ball fountain",
			len:         1,
			jugglers:    1,
			props:       4,
			height:      4,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("1111"),
		},
		{
			input:       "5",
			description: "5 ball cascade",
			len:         1,
			jugglers:    1,
			props:       5,
			height:      5,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("11111"),
		},
		{
			input:       "51",
			description: "3b shower",
			len:         2,
			jugglers:    1,
			props:       3,
			height:      5,
			period:      2,
			excited:     true,
			prime:       true,
			states:      vanillaStates("1101", "10101"),
		},
		{
			input:    "441",
			len:      3,
			jugglers: 1,
			props:    3,
			height:   4,
			period:   3,
			excited:  false,
			prime:    true,
			states:   vanillaStates("111", "1101", "1011"),
		},
		{
			input:    "73",
			len:      2,
			jugglers: 1,
			props:    5,
			height:   7,
			period:   2,
			excited:  true,
			prime:    true,
			states:   vanillaStates("111101", "1110101"),
		},
		{
			input:    "561",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   6,
			period:   3,
			excited:  true,
			prime:    true,
			states:   vanillaStates("11101", "11011", "101101"),
		},
		{
			input:    "741",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   7,
			period:   3,
			excited:  true,
			prime:    true,
			states:   vanillaStates("11101", "1101001", "101101"),
		},
		{
			input:    "771",
			len:      3,
			jugglers: 1,
			props:    5,
			height:   7,
			period:   3,
			excited:  true,
			prime:    true,
			states:   vanillaStates("111011", "1101101", "1011011"),
		},
		{
			input:    "774",
			len:      3,
			jugglers: 1,
			props:    6,
			height:   7,
			period:   3,
			prime:    true,
			excited:  false,
			states:   vanillaStates("111111", "1111101", "1111011"),
		},
		{
			input:    "723",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   7,
			period:   3,
			excited:  true,
			states:   vanillaStates("11101", "1101001", "111001"),
		},
		{
			input:    "753",
			len:      3,
			jugglers: 1,
			props:    5,
			height:   7,
			period:   3,
			excited:  false,
			states:   multiplexStates("11111", "1111001", "111011"),
		},
		{
			input:    "[33]33",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   3,
			period:   3,
			states:   multiplexStates("211", "112", "121"),
		},
		{
			input:       "[55]",
			description: "5 ball duplexes",
			len:         1,
			jugglers:    1,
			props:       10,
			height:      5,
			period:      1,
			states:      multiplexStates("22222"),
		},
		{
			input:       "[333]",
			description: "3 ball triplexes",
			len:         1,
			jugglers:    1,
			props:       9,
			height:      3,
			period:      1,
			states:      multiplexStates("333"),
		},
		{
			input:    "[53]22",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   5,
			period:   3,
			states:   multiplexStates("211", "11101", "1201"),
		},
		{
			input:    "[43]23",
			len:      3,
			jugglers: 1,
			props:    4,
			height:   4,
			period:   3,
			states:   multiplexStates("211", "1111", "121"),
		},
		{
			input:    "[54][22]2",
			len:      3,
			jugglers: 1,
			props:    5,
			height:   5,
			period:   3,
			states:   multiplexStates("2210", "21011", "1211"),
		},
		{
			input:    "<3|3>",
			len:      1,
			jugglers: 2,
			props:    3, // TODO(passing) 6
			height:   3,
			// period:   1,
		},
		{
			input:    "(3,3)",
			len:      1,
			jugglers: 1,
			props:    3,
			height:   3,
			// period:   1,
		},
		{
			input:    "(o,o)",
			len:      1,
			jugglers: 1,
			props:    24,
			height:   24,
			// period:   1,
		},
	}

	for _, tc := range tests {
		t.Run(tc.input, func(t *testing.T) {
			s, err := siteswap.New(tc.input)
			if err != nil {
				t.Errorf("expected valid for %q, got error: %v", tc.input, err)
				return
			}
			if s.Len() != tc.len {
				t.Errorf("Len: expected %d, got %d", tc.len, s.Len())
			}
			if s.Jugglers() != tc.jugglers {
				t.Errorf("Jugglers: expected %d, got %d", tc.jugglers, s.Jugglers())
			}
			if s.Props() != tc.props {
				t.Errorf("Props: expected %d, got %d", tc.props, s.Props())
			}
			if s.Height() != tc.height {
				t.Errorf("Height: expected %d, got %d", tc.height, s.Height())
			}
			if s.Period() != tc.period {
				t.Errorf("Period: expected %d, got %d", tc.period, s.Period())
			}
			if s.Excited() != tc.excited {
				t.Errorf("Excited: expected %v, got %v", tc.excited, s.Excited())
			}
			// TODO check prime
			expectedStr := tc.str
			if expectedStr == "" {
				expectedStr = tc.input
			}
			if s.String() != expectedStr {
				t.Errorf("String: expected %q, got %q", expectedStr, s.String())
			}
			idx := 0
			for state := range s.States() {
				if idx >= len(tc.states) {
					t.Errorf("Too many states for %q, expected %d, got %d", tc.input, len(tc.states), s.Len())
					break
				}
				if !state.Equal(tc.states[idx]) {
					t.Errorf("State %d: expected %q, got %q", idx, tc.states[idx], state.String())
				}
				idx++
			}
			if idx < len(tc.states) {
				t.Errorf("Not enough states for %q, expected %d, got %d", tc.input, len(tc.states), idx)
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
