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

func texts(t *testing.T, p ParsedPattern, juggler int) []string {
	t.Helper()
	require.Less(t, juggler, len(p.Jugglers))
	return prelude.Map(p.Jugglers[juggler].Tokens, func(tok BeatToken) string {
		return tok.Text
	})
}

func TestParseTokensVanilla(t *testing.T) {
	p := ParseTokens("531")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	assert.Equal(t, 3, p.Period)
	require.Len(t, p.Jugglers, 1)
	assert.Equal(t, []string{"5", "3", "1"}, texts(t, p, 0))
}

func TestParseTokensMultiplex(t *testing.T) {
	p := ParseTokens("[43]23")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	assert.Equal(t, []string{"[43]", "2", "3"}, texts(t, p, 0))
	tokens := p.Jugglers[0].Tokens
	assert.Equal(t, []Height{4, 3}, tokens[0].Heights)
	assert.Equal(t, []Height{2}, tokens[1].Heights)
}

func TestParseTokensSyncRestBeat(t *testing.T) {
	p := ParseTokens("(4,4)")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	assert.Equal(t, []string{"(4,4)", ""}, texts(t, p, 0))
	tokens := p.Jugglers[0].Tokens
	assert.False(t, tokens[0].IsRest, "isRest: got %v,%v, want false,true", tokens[0].IsRest, tokens[1].IsRest)
	assert.True(t, tokens[1].IsRest, "isRest: got %v,%v, want false,true", tokens[0].IsRest, tokens[1].IsRest)
	assert.Empty(t, tokens[1].Heights)
	assert.Equal(t, 2, p.Period)
}

func TestParseTokensExtendedHeights(t *testing.T) {
	p := ParseTokens("b97")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	assert.Equal(t, []string{"b", "9", "7"}, texts(t, p, 0))
}

func TestParseTokensPassing(t *testing.T) {
	p := ParseTokens("<3p|3p>")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	require.Len(t, p.Jugglers, 2)
	for j := range p.Jugglers {
		assert.Equal(t, []string{"3p"}, texts(t, p, j), "juggler %d texts mismatch", j)
	}
}

func TestParseTokensAsterisk(t *testing.T) {
	p := ParseTokens("(6x,4)*")
	require.True(t, p.Valid, "expected valid, got error %q", p.Error)
	assert.Equal(t, []string{"(6x,4)", "", "(4,6x)", ""}, texts(t, p, 0))
	assert.Equal(t, 4, p.Period)
}

func TestParseTokensInvalid(t *testing.T) {
	for _, notation := range []string{"[43]2", "!!!", ""} {
		p := ParseTokens(notation)
		assert.False(t, p.Valid, "%q: expected invalid", notation)
		assert.NotEmpty(t, p.Error, "%q: expected a non-empty error", notation)
		assert.NotNil(t, p.Jugglers, "%q: jugglers should be empty but not nil, got %v", notation, p.Jugglers)
		assert.Empty(t, p.Jugglers, "%q: jugglers should be empty but not nil, got %v", notation, p.Jugglers)
	}
}

func TestParsedPatternMarshalsEmptySlices(t *testing.T) {
	invalid, err := json.Marshal(ParseTokens("[43]2"))
	require.NoError(t, err)
	assert.NotContains(t, string(invalid), "null")
	rest := must.OK(json.Marshal(ParseTokens("(4,4)")))(t)
	assert.NotContains(t, string(rest), "null")
	assert.Contains(t, string(rest), `"heights":[]`)
}
