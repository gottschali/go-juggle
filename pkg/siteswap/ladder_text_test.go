package siteswap

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var update = flag.Bool("update", false, "rewrite the golden files of the text ladders")

// TestLadderTextGolden compares the drawn ladders with the files in
// testdata/ladder: `go test ./pkg/siteswap -run TestLadderTextGolden -update`
// rewrites them, and the diff shows what changed.
func TestLadderTextGolden(t *testing.T) {
	cases := []struct {
		notation string
		length   LadderLength
		hands    int
	}{
		{"3", LadderLength{Periods: 3}, 1},
		{"3", LadderLength{Periods: 3}, 2},
		{"531", LadderLength{}, 1},
		{"531", LadderLength{}, 2},
		{"441", LadderLength{Full: true}, 2},
		{"741", LadderLength{Full: true}, 1},
		{"741", LadderLength{Periods: 2}, 2},
		{"(4,2x)(2x,4)", LadderLength{Periods: 2}, 2},
		{"[34]1", LadderLength{Periods: 2}, 1},
		{"<3p|3p>", LadderLength{Periods: 2}, 2},
	}
	for _, c := range cases {
		name := fmt.Sprintf("%s_%d", strings.NewReplacer("(", "", ")", "", ",", "", "[", "", "]", "", "<", "", ">", "", "|", "_").Replace(c.notation), c.hands)
		t.Run(name, func(t *testing.T) {
			l, err := NewLadder(c.notation, c.length)
			require.NoError(t, err)
			got := l.Text(LadderText{Hands: c.hands})
			golden := filepath.Join("testdata", "ladder", name+".txt")
			if *update {
				require.NoError(t, os.MkdirAll(filepath.Dir(golden), 0o755))
				require.NoError(t, os.WriteFile(golden, []byte(got), 0o644))
			}
			want, err := os.ReadFile(golden)
			require.NoError(t, err, "no golden file: run with -update")
			assert.Equal(t, string(want), got)
		})
	}
}

// TestLadderTextColors checks the colour escapes are only there when asked,
// and that every colour mode tells the same drawing.
func TestLadderTextColors(t *testing.T) {
	l, err := NewLadder("531", LadderLength{})
	require.NoError(t, err)
	plain := l.Text(LadderText{})
	assert.NotContains(t, plain, "\x1b[")
	for _, mode := range []LadderColor{ColorOrbit, ColorProp, ColorHeight} {
		coloured := l.Text(LadderText{Color: mode})
		assert.Contains(t, coloured, "\x1b[38;5;", mode)
		assert.Equal(t, plain, stripANSI(coloured), mode)
	}
	// two orbits, so two colours; three props, so three
	assert.Len(t, escapesIn(l.Text(LadderText{Color: ColorOrbit})), 2)
	assert.Len(t, escapesIn(l.Text(LadderText{Color: ColorProp})), 3)
}

func stripANSI(s string) string {
	var sb strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == 0x1b {
			for i < len(s) && s[i] != 'm' {
				i++
			}
			continue
		}
		sb.WriteByte(s[i])
	}
	return sb.String()
}

func escapesIn(s string) map[string]bool {
	out := map[string]bool{}
	for rest := s; ; {
		i := strings.Index(rest, "\x1b[38;5;")
		if i < 0 {
			return out
		}
		rest = rest[i:]
		j := strings.IndexByte(rest, 'm')
		out[rest[:j]] = true
		rest = rest[j:]
	}
}

func TestHandName(t *testing.T) {
	for _, tc := range []struct {
		name                       string
		line, perJuggler, jugglers int
		want                       string
	}{
		{"one hand of one juggler is not labelled", 0, 1, 1, ""},
		{"a juggler's right", 0, 2, 1, "R"},
		{"a juggler's left", 1, 2, 1, "L"},
		{"the second juggler's right", 2, 2, 2, "R2"},
		{"the second juggler's left", 3, 2, 2, "L2"},
		{"the first of two jugglers", 0, 2, 2, "R1"},
		{"jugglers with one hand each are numbered", 2, 1, 3, "3"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, handName(tc.line, tc.perJuggler, tc.jugglers))
		})
	}
}
