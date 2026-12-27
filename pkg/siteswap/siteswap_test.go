package siteswap_test

import (
	"encoding/csv"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func TestSiteswapValidation(t *testing.T) {
	cases := []struct {
		input string
		valid bool
	}{
		{"3a", false},                   // average
		{"a3", false},                   // average
		{"54", false},                   // average / collision
		{"543", false},                  // collision
		{"332", false},                  // average / collision
		{"3324", false},                 // collision
		{"(3,2x)", false},               // average
		{"(4,4x)", false},               // both land in the left hand
		{"(4x,4)", false},               // both land in the right hand
		{"(3,3)", false},                // odd: lands between sync beats
		{"(b,b)", false},                // odd
		{"(4,2)(2,4)", false},           // collision
		{"(6,6)(4,4)(2,2)", false},      // collision
		{"(8,8)(8,8)(4,4)(4,4)", false}, // collision
		{"<(4,4)|2|1>", false},          // sync and async jugglers mixed
		{"<(4,4)|3>", false},            // sync and async jugglers mixed
		{"", false},                     // empty input
		{"(4,4)", true},                 // sync pattern
		{"(4x,4x)", true},               // sync crossing
		{"(4,2x)(2x,4)", true},          // sync
		{"(4,2x)*", true},               // sync, the other half mirrored
		{"(6x,4)*", true},               // sync, the other half mirrored
		{"<4p3|3p4>", true},             // passing that fails the average test per hand
		{"[33]33", true},                // multiplex
		{"[33]3", false},                // multiplex
		{"(4p,4)", false},               // pass in non-passing
		{"(4,4p)", false},               // pass in non-passing
		{"42x", false},                  // x on an async throw
		{"<3x|3>", false},               // likewise when passing
		{"<(4x,4x)|(4x,4x)>", true},     // sync passing crosses
		{"<3|3>", true},                 // passing pattern
		{"<3|3|3>", true},               // passing with 3 jugglers
		{"<3|3|3|3>", true},             // passing with 4 jugglers
		{"(a,a)", true},                 // sync with throw height 10
		{"(o,o)", true},                 // sync with max allowed throw height
		{"(p,p)", false},                // throw height above max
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

func syncStates(strs ...string) []siteswap.State {
	res := make([]siteswap.State, len(strs))
	for i, s := range strs {
		st, err := siteswap.NewSyncState(s)
		if err != nil {
			panic(err)
		}
		res[i] = st
	}
	return res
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
		jugglers    int
		props       int
		height      siteswap.Height
		period      int
		excited     bool
		prime       bool
		str         string
		states      []siteswap.State
		composition []string
		entry       string
	}{
		{
			input:       "3",
			description: "3 ball cascade",
			jugglers:    1,
			props:       3,
			height:      3,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("111"),
			composition: []string{"3"},
		},
		{
			input:       "33",
			description: "3 ball cascade",
			jugglers:    1,
			props:       3,
			height:      3,
			period:      2,
			excited:     false,
			prime:       false,
			states:      vanillaStates("111", "111"),
			composition: []string{"3", "3"},
		},
		{
			input:       "4",
			description: "4 ball fountain",
			jugglers:    1,
			props:       4,
			height:      4,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("1111"),
			composition: []string{"4"},
		},
		{
			input:       "5",
			description: "5 ball cascade",
			jugglers:    1,
			props:       5,
			height:      5,
			period:      1,
			excited:     false,
			prime:       true,
			states:      vanillaStates("11111"),
			composition: []string{"5"},
		},
		{
			input:       "51",
			description: "3b shower",
			jugglers:    1,
			props:       3,
			height:      5,
			period:      2,
			excited:     true,
			entry:       "4",
			prime:       true,
			states:      vanillaStates("1101", "10101"),
			composition: []string{"51"},
		},
		{
			input:       "441",
			jugglers:    1,
			props:       3,
			height:      4,
			period:      3,
			excited:     false,
			prime:       true,
			states:      vanillaStates("111", "1101", "1011"),
			composition: []string{"441"},
		},
		{
			input:       "5561623",
			jugglers:    1,
			props:       4,
			height:      6,
			period:      7,
			excited:     false,
			prime:       false,
			states:      vanillaStates("1111", "11101", "11011", "101101", "11101", "110101", "11101"),
			composition: []string{"561", "62", "53"},
		},
		{
			input:       "73",
			jugglers:    1,
			props:       5,
			height:      7,
			period:      2,
			excited:     true,
			entry:       "6",
			prime:       true,
			states:      vanillaStates("111101", "1110101"),
			composition: []string{"73"},
		},
		{
			input:       "561",
			jugglers:    1,
			props:       4,
			height:      6,
			period:      3,
			excited:     true,
			entry:       "5",
			prime:       true,
			states:      vanillaStates("11101", "11011", "101101"),
			composition: []string{"561"},
		},
		{
			input:       "741",
			jugglers:    1,
			props:       4,
			height:      7,
			period:      3,
			excited:     true,
			entry:       "5",
			prime:       true,
			states:      vanillaStates("11101", "1101001", "101101"),
			composition: []string{"741"},
		},
		{
			input:       "771",
			jugglers:    1,
			props:       5,
			height:      7,
			period:      3,
			excited:     true,
			entry:       "66",
			prime:       true,
			states:      vanillaStates("111011", "1101101", "1011011"),
			composition: []string{"771"},
		},
		{
			input:       "774",
			jugglers:    1,
			props:       6,
			height:      7,
			period:      3,
			excited:     false,
			prime:       true,
			states:      vanillaStates("111111", "1111101", "1111011"),
			composition: []string{"774"},
		},
		{
			input:       "723",
			jugglers:    1,
			props:       4,
			height:      7,
			period:      3,
			excited:     true,
			entry:       "5",
			prime:       true,
			states:      vanillaStates("11101", "1101001", "111001"),
			composition: []string{"723"},
		},
		{
			input:       "753",
			jugglers:    1,
			props:       5,
			height:      7,
			period:      3,
			excited:     false,
			prime:       true,
			states:      multiplexStates("11111", "1111001", "111011"),
			composition: []string{"753"},
		},
		{
			input:       "[33]33",
			jugglers:    1,
			props:       4,
			height:      3,
			period:      3,
			states:      multiplexStates("211", "112", "121"),
			prime:       true,
			composition: []string{"[33]33"},
			excited:     true, // never 22, the duplex ground state of 4 props
			entry:       "[32]",
		},
		{
			input:       "[55]",
			description: "5 ball duplexes",
			jugglers:    1,
			props:       10,
			height:      5,
			period:      1,
			states:      multiplexStates("22222"),
			prime:       true,
			composition: []string{"[55]"},
		},
		{
			input:       "[333]",
			description: "3 ball triplexes",
			jugglers:    1,
			props:       9,
			height:      3,
			period:      1,
			states:      multiplexStates("333"),
			prime:       true,
			composition: []string{"[333]"},
		},
		{
			input:       "[53]22",
			jugglers:    1,
			props:       4,
			height:      5,
			period:      3,
			states:      multiplexStates("211", "11101", "1201"),
			prime:       true,
			composition: []string{"[53]22"},
			excited:     true, // never 22, the duplex ground state of 4 props
			entry:       "[32]",
		},
		{
			input:       "[43]23",
			jugglers:    1,
			props:       4,
			height:      4,
			period:      3,
			states:      multiplexStates("211", "1111", "121"),
			prime:       true,
			composition: []string{"[43]23"},
			excited:     true, // never 22, the duplex ground state of 4 props
			entry:       "[32]",
		},
		{
			input:       "[54][22]2",
			jugglers:    1,
			props:       5,
			height:      5,
			period:      3,
			states:      multiplexStates("2210", "21011", "1211"),
			prime:       true,
			composition: []string{"[54][22]2"},
		},
		{
			input:       "<3|3>",
			jugglers:    2,
			props:       6, // 3 each
			height:      3,
			period:      1,
			prime:       true,
			composition: []string{"<3|3>"},
		},
		{
			input:       "(4,4)",
			jugglers:    1,
			props:       4,
			height:      4,
			period:      1,
			prime:       true,
			composition: []string{"(4,4)"},
			states:      syncStates("11|11"),
		},
		{
			input:       "(o,o)",
			jugglers:    1,
			props:       24,
			height:      24,
			period:      1,
			prime:       true,
			composition: []string{"(o,o)"},
			states:      syncStates("111111111111|111111111111"),
		},
	}

	for _, tc := range tests {
		t.Run(tc.input, func(t *testing.T) {
			s, err := siteswap.New(tc.input)
			if err != nil {
				t.Errorf("expected valid for %q, got error: %v", tc.input, err)
				return
			}
			assert.Equal(t, tc.jugglers, s.Jugglers)
			assert.Equal(t, tc.props, s.Props)
			assert.Equal(t, tc.height, s.MaxHeight)
			assert.Equal(t, tc.period, s.Period)
			assert.Equal(t, tc.excited, s.IsExcited)
			assert.Equal(t, tc.prime, s.IsPrime)
			assert.Equal(t, tc.entry, s.Entry)
			assert.Equal(t, tc.composition, s.Composition)
			str := tc.str
			if str == "" {
				str = tc.input
			}
			assert.Equal(t, str, s.String())
			require.Len(t, s.States, len(tc.states))
			for i, state := range s.States {
				assert.True(t, siteswap.StatesEqual(state, tc.states[i]), "state %d: %s, want %s", i, state, tc.states[i])
			}
		})
	}
}

func TestParsingSuite(t *testing.T) {
	files, err := filepath.Glob("testdata/*.csv")
	require.NoError(t, err)
	for _, file := range files {
		t.Run(file, func(t *testing.T) {
			f, err := os.Open(file)
			require.NoError(t, err, "failed to read file %s", file)
			defer func() {
				require.NoError(t, f.Close(), "failed to close file %s", file)
			}()
			reader := csv.NewReader(f)
			reader.Comma = ';'
			reader.Comment = '#'
			for {
				record, err := reader.Read()
				if record == nil {
					break
				}
				require.NoError(t, err, "failed to read record from %s", file)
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
				assert.Equal(t, siteSwapInput, result.String(), "%v:%v expected %s, got %s", file, line, siteSwapInput, result.String())
			}
		})
	}
}

func TestLongPrimeSiteswaps(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping long prime siteswap tests in short mode")
	}
	type primeTest struct {
		props int
		input string
	}

	// Table from Boyce's prime siteswap list (https://web.archive.org/web/20110317025440/http://www.jugglingdb.com:80/compendium/boyce/prime_list.html#4_8)
	//nolint:lll
	var tests = []primeTest{
		// 1 ball
		{1, "1"},
		{1, "20"},
		{1, "300"},
		{1, "4000"},
		{1, "50000"},
		{1, "600000"},
		{1, "7000000"},
		{1, "80000000"},
		{1, "900000000"},
		{1, "a000000000"},
		// 2 balls
		{2, "2"},
		{2, "330"},
		{2, "4130"},
		{2, "52050400"},
		{2, "620500605000"},
		{2, "730070060007060000"},
		{2, "830070008007000080700000"},
		{2, "94000900080000900800000908000000"},
		{2, "a400090000a000900000a009000000a090000000"},
		{2, "b50000b0000a00000b000a000000b00a0000000b0a00000000"},
		{2, "c50000b00000c0000b000000c000b0000000c00b00000000c0b000000000"},
		// 3 balls
		{3, "3"},
		{3, "4440"},
		{3, "55150530"},
		{3, "661600640606130"},
		{3, "773007071700706070074007706000"},
		{3, "8818000086080008600800820808007008080700080860000"},
		{3, "99500009091900009080900009700900091900900080800900908000900960000990800000"},
		{3, "aa300a0000a6000a0a0090000a0a0900000a0a4000a00a090000a00a20a000a00900a000a09000a000a60000aa00900000aa09000000"},
		{3, "bb1b0000000b70b0000b00a00b0000b0a000b0000b70000b0b00a00000b0b0a000000b0b50000b00b0a00000b00b300b000b00a000b000b0a0000b000b50000bb000a00000bb009000000"},
		{3, "cc1c00000000c90c000000c0b00c000000c9000c0000c0b0000c0000c20c000c0000b00b000c000c00b0000c000c0b00000c000c9000000c0c0b0000000c0c300c00000c0b000c00000c80000c00c00b00000c00c0b000000c00c7000000cc00a0000000"},
		{3, "dd20d00000000d900d00000d00c000d00000d0c0000d00000d900000d00d00c000000d00d0c0000000d00d7000000d0d00c0000000d0d0c00000000d0d300d000000d0c000d000000d90000d000d00c00000d000d0c000000d000d300d0000d000c000d0000d00c0000d0000d0c00000d0000d8000000dd000b0000000dd0c000000000"},
		// 4 balls
		{4, "4"},
		{4, "55550"},
		{4, "666160661640"},
		{4, "777170077307707170770607077400"},
		{4, "8881800088508008840088081800880181808800708088070080885000"},
		{4, "9994000909919000909509009908009009950009909190009908090009950090909190090908090090920990090800990096000999080000"},
		{4, "aaa1a00000aa70a0000aa400a7000aa0a090000aa0a20a000aa0900a000aa6000a0a0a1a000a0a090a000a0a400aa00a09000aa00a20a00aa00900a00aa09000a00aa300a0a00a1a0090a00a0a0900a00a0a6000a0aa090000a0aa700000"},
		// 5 balls
		{5, "5"},
		{5, "666660"},
		{5, "777717077717707740"},
		{5, "858880807088807800888308808818088086080888400"},
		{5, "9999300909991900909940909909190909908090909920990909700990991900990970900999190900993099900970099909300999908000"},
		// 6 balls
		{6, "6"},
		{6, "7777770"},
		{6, "888881808888188088818850"},
		{6, "77799908919099990809099992099099919099099191999099050"},
		// 7 balls
		{7, "7"},
		{7, "88888880"},
		{7, "99999919099999199099991999099950"},
		{7, "aaaaaa1a00aaaaa1aa00aaaa40aaa0aaa1a0aaa0aa1aa0aaa0a80aa0aaaa1a0aa0aaa60a0aaaaa1a0a0aaaa1aa0a0aaa40aaaa0aa700"},
		// 8 balls
		{8, "8"},
		{8, "999999990"},
		{8, "aaaaaaa1a0aaaaaa1aa0aaaaa1aaa0aaaa1aaa60"},
		// 9 balls
		{9, "9"},
		{9, "aaaaaaaaa0"},
		{9, "bbbbbbbb1b0bbbbbbb1bb0bbbbbb1bbb0bbbbb1bbbb0bbbb60"},
	}

	for _, tc := range tests {
		t.Run(tc.input, func(t *testing.T) {
			s, err := siteswap.New(tc.input)
			if err != nil {
				t.Errorf("expected valid for %q, got error: %v", tc.input, err)
				return
			}
			assert.Equal(t, tc.props, s.Props)
			assert.True(t, s.IsPrime, "Expected prime for %q, got composite", tc.input)
		})
	}
}

func TestSiteswapHeights(t *testing.T) {
	cases := []struct {
		input string
		want  []siteswap.Height
	}{
		{"3", []siteswap.Height{3}},
		{"441", []siteswap.Height{1, 4}},
		{"b97531", []siteswap.Height{1, 3, 5, 7, 9, 11}},
		{"[33]33", []siteswap.Height{3}},
		{"[43]23", []siteswap.Height{2, 3, 4}},
		{"(4x,4x)", []siteswap.Height{4}},
		{"(4,2x)(2x,4)", []siteswap.Height{2, 4}},
		{"<3|3>", []siteswap.Height{3}},
	}
	for _, c := range cases {
		s := must.OK(siteswap.New(c.input))(t, "New(%q)", c.input)
		assert.Equal(t, c.want, s.Heights, "Heights(%q) = %v, want %v", c.input, s.Heights, c.want)
	}
}

// TestIsNormalized checks that a pattern in its canonical form is taken for
// it however it is spelled, and one in another form is not.
func TestIsNormalized(t *testing.T) {
	for notation, want := range map[string]bool{
		"531":                       true,
		"5,3,1":                     true,
		"144":                       false,
		"531531":                    false,
		"[6,6][4,4]":                true,
		"[46]2":                     false,
		"(4,2x)*":                   true,
		"(4,2x)(2x,4)":              false,
		"<3pB3|3pA3>":               true,
		"4.5p 3 3":                  true,
		"({4,4,4},{6,6})":           true,
		"({444},{66})":              true,
		"({6,6},{4,4,4})":           false,
		"({4,4,4,4,4,4},{6,6,6,6})": false,
	} {
		s := must.OK(siteswap.New(notation))(t)
		assert.Equal(t, want, s.IsNormalized, notation)
	}
}
