package siteswap

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// The expectations in this file are ported from
// frontend/src/lib/siteswapBeats.test.ts and pin the behavior the trainer
// observed with the universal-siteswap library, in particular the implicit
// rest beat after every synchronous beat and asterisk expansion.

func texts(t *testing.T, p ParsedPattern, juggler int) []string {
	t.Helper()
	if juggler >= len(p.Jugglers) {
		t.Fatalf("juggler %d out of range (%d jugglers)", juggler, len(p.Jugglers))
	}
	return Map(p.Jugglers[juggler].Tokens, func(tok BeatToken) string {
		return tok.Text
	})
}

func TestParseTokensVanilla(t *testing.T) {
	p := ParseTokens("531")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if p.Period != 3 {
		t.Errorf("period: got %d, want 3", p.Period)
	}
	if len(p.Jugglers) != 1 {
		t.Fatalf("jugglers: got %d, want 1", len(p.Jugglers))
	}
	if diff := cmp.Diff([]string{"5", "3", "1"}, texts(t, p, 0)); diff != "" {
		t.Errorf("texts mismatch (-want +got):\n%s", diff)
	}
}

func TestParseTokensMultiplex(t *testing.T) {
	p := ParseTokens("[43]23")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if diff := cmp.Diff([]string{"[43]", "2", "3"}, texts(t, p, 0)); diff != "" {
		t.Errorf("texts mismatch (-want +got):\n%s", diff)
	}
	tokens := p.Jugglers[0].Tokens
	if diff := cmp.Diff([]Height{4, 3}, tokens[0].Heights); diff != "" {
		t.Errorf("multiplex heights mismatch (-want +got):\n%s", diff)
	}
	if diff := cmp.Diff([]Height{2}, tokens[1].Heights); diff != "" {
		t.Errorf("single throw heights mismatch (-want +got):\n%s", diff)
	}
}

func TestParseTokensSyncRestBeat(t *testing.T) {
	p := ParseTokens("(4,4)")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if diff := cmp.Diff([]string{"(4,4)", ""}, texts(t, p, 0)); diff != "" {
		t.Errorf("texts mismatch (-want +got):\n%s", diff)
	}
	tokens := p.Jugglers[0].Tokens
	if tokens[0].IsRest || !tokens[1].IsRest {
		t.Errorf("isRest: got %v,%v, want false,true", tokens[0].IsRest, tokens[1].IsRest)
	}
	if len(tokens[1].Heights) != 0 {
		t.Errorf("rest heights: got %v, want empty", tokens[1].Heights)
	}
	if p.Period != 2 {
		t.Errorf("period: got %d, want 2", p.Period)
	}
}

func TestParseTokensExtendedHeights(t *testing.T) {
	p := ParseTokens("b97")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if diff := cmp.Diff([]string{"b", "9", "7"}, texts(t, p, 0)); diff != "" {
		t.Errorf("texts mismatch (-want +got):\n%s", diff)
	}
}

func TestParseTokensPassing(t *testing.T) {
	p := ParseTokens("<3p|3p>")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if len(p.Jugglers) != 2 {
		t.Fatalf("jugglers: got %d, want 2", len(p.Jugglers))
	}
	for j := range p.Jugglers {
		if diff := cmp.Diff([]string{"3p"}, texts(t, p, j)); diff != "" {
			t.Errorf("juggler %d texts mismatch (-want +got):\n%s", j, diff)
		}
	}
}

func TestParseTokensAsterisk(t *testing.T) {
	p := ParseTokens("(6x,4)*")
	if !p.Valid {
		t.Fatalf("expected valid, got error %q", p.Error)
	}
	if diff := cmp.Diff([]string{"(6x,4)", "", "(4,6x)", ""}, texts(t, p, 0)); diff != "" {
		t.Errorf("texts mismatch (-want +got):\n%s", diff)
	}
	if p.Period != 4 {
		t.Errorf("period: got %d, want 4", p.Period)
	}
}

func TestParseTokensInvalid(t *testing.T) {
	for _, notation := range []string{"[43]2", "!!!", ""} {
		p := ParseTokens(notation)
		if p.Valid {
			t.Errorf("%q: expected invalid", notation)
		}
		if p.Error == "" {
			t.Errorf("%q: expected a non-empty error", notation)
		}
		if p.Jugglers == nil || len(p.Jugglers) != 0 {
			t.Errorf("%q: jugglers should be empty but not nil, got %v", notation, p.Jugglers)
		}
	}
}

func TestParsedPatternMarshalsEmptySlices(t *testing.T) {
	invalid, err := json.Marshal(ParseTokens("[43]2"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(invalid), "null") {
		t.Errorf("invalid pattern JSON contains null: %s", invalid)
	}
	rest, err := json.Marshal(ParseTokens("(4,4)"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(rest), "null") {
		t.Errorf("sync pattern JSON contains null: %s", rest)
	}
	if !strings.Contains(string(rest), `"heights":[]`) {
		t.Errorf("rest beat should marshal heights as []: %s", rest)
	}
}
