package siteswap

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/gottschali/go-juggle/pkg/prelude"
)

// The expectations in this file are ported from
// frontend/src/lib/siteswapBeats.test.ts and pin the behavior the trainer
// observed with the universal-siteswap library, in particular the implicit
// rest beat after every synchronous beat and asterisk expansion.

// beats returns the notation's beats, failing the test if it is invalid.
func beats(t *testing.T, notation string) [][]BeatToken {
	t.Helper()
	return must.OK(New(notation))(t, "%s", notation).Beats
}

func texts(row []BeatToken) []string {
	return prelude.Map(row, func(tok BeatToken) string {
		return tok.Text
	})
}

func TestBeatsVanilla(t *testing.T) {
	b := beats(t, "531")
	require.Len(t, b, 1)
	assert.Equal(t, []string{"5", "3", "1"}, texts(b[0]))
}

func TestBeatsVanillaZero(t *testing.T) {
	b := beats(t, "504")
	assert.Equal(t, []string{"5", "0", "4"}, texts(b[0]))
	assert.True(t, b[0][1].IsRest, "a 0 throws nothing")
	assert.Empty(t, b[0][1].Heights)
}

func TestBeatsMultiplex(t *testing.T) {
	b := beats(t, "[43]23")
	assert.Equal(t, []string{"[43]", "2", "3"}, texts(b[0]))
	assert.Equal(t, []Height{4, 3}, b[0][0].Heights)
	assert.Equal(t, []Height{2}, b[0][1].Heights)
}

func TestBeatsSyncRestBeat(t *testing.T) {
	b := beats(t, "(4,4)")
	assert.Equal(t, []string{"(4,4)", ""}, texts(b[0]))
	assert.False(t, b[0][0].IsRest, "the pair is thrown")
	assert.True(t, b[0][1].IsRest, "the beat after the pair is a rest")
	assert.Equal(t, []Height{4, 4}, b[0][0].Heights)
	assert.Empty(t, b[0][1].Heights)
}

func TestBeatsExtendedHeights(t *testing.T) {
	assert.Equal(t, []string{"b", "9", "7"}, texts(beats(t, "b97")[0]))
}

func TestBeatsPassing(t *testing.T) {
	b := beats(t, "<3p|3p>")
	require.Len(t, b, 2)
	for j, row := range b {
		assert.Equal(t, []string{"3p"}, texts(row), "juggler %d texts mismatch", j)
	}
}

func TestBeatsAsterisk(t *testing.T) {
	assert.Equal(t, []string{"(6x,4)", "", "(4,6x)", ""}, texts(beats(t, "(6x,4)*")[0]))
}

func TestBeatsMarshalEmptySlices(t *testing.T) {
	rest := must.OK(json.Marshal(beats(t, "(4,4)")))(t)
	assert.NotContains(t, string(rest), "null")
	assert.Contains(t, string(rest), `"heights":[]`)
}
