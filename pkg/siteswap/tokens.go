package siteswap

import "strings"

// BeatToken is a single beat of a pattern prepared for display and timing,
// e.g. by a metronome or animation that steps through the pattern beat by beat.
type BeatToken struct {
	// Text is the display string for this beat, e.g. "5", "[43]", "(4,4)".
	// It is empty for a rest beat.
	Text string `json:"text"`
	// Heights are the throw heights thrown on this beat (zero throws excluded).
	Heights []Height `json:"heights"`
	// IsRest is true for beats without any throw, such as the implicit
	// empty beat following every synchronous beat.
	IsRest bool `json:"isRest"`
}

// JugglerTokens holds the beat tokens of a single juggler.
type JugglerTokens struct {
	Tokens []BeatToken `json:"tokens"`
}

// ParsedPattern is the beat-token representation of a siteswap.
// All jugglers share the same global period.
type ParsedPattern struct {
	Valid  bool   `json:"valid"`
	Error  string `json:"error,omitempty"`
	Period int    `json:"period"`
	// Jugglers has one entry per juggler: length 1 for solo, N for passing.
	Jugglers []JugglerTokens `json:"jugglers"`
}

func invalidPattern(err error) ParsedPattern {
	return ParsedPattern{
		Valid:    false,
		Error:    err.Error(),
		Jugglers: []JugglerTokens{},
	}
}

// ParseTokens parses a siteswap and splits it into per-juggler beat tokens.
// Synchronous beats are followed by an implicit rest beat and an asterisk
// repeats the pattern with hands swapped, so the resulting period reflects
// actual beats juggled rather than the notation length.
// Invalid patterns yield Valid == false with the reason in Error.
func ParseTokens(notation string) ParsedPattern {
	w, err := parse(notation)
	if err != nil {
		return invalidPattern(err)
	}
	if err := w.Validate(); err != nil {
		return invalidPattern(err)
	}
	if w.v != nil {
		return vanillaTokens(w.v)
	}
	return multiHandedTokens(w.m)
}

func vanillaTokens(v *VanillaSiteswap) ParsedPattern {
	tokens := make([]BeatToken, 0, len(v.heights))
	for _, h := range v.heights {
		t := BeatToken{Text: h.String(), Heights: []Height{}, IsRest: h == 0}
		if h > 0 {
			t.Heights = append(t.Heights, h)
		}
		tokens = append(tokens, t)
	}
	return ParsedPattern{
		Valid:    true,
		Period:   len(tokens),
		Jugglers: []JugglerTokens{{Tokens: tokens}},
	}
}

func restToken() BeatToken {
	return BeatToken{Text: "", Heights: []Height{}, IsRest: true}
}

func multiHandedTokens(m *MultiHandedSiteswap) ParsedPattern {
	byJuggler := m.byJuggler()
	jugglers := make([]JugglerTokens, 0, len(byJuggler))
	for j, beats := range byJuggler {
		hands := m.jugglerHands[j]
		// A two-handed juggler throws synchronously and pauses on the
		// following beat, like the implicit rest in "(4,4)".
		sync := hands == 2
		tokens := make([]BeatToken, 0, 2*len(beats))
		tokens = appendBeatTokens(tokens, beats, hands, sync, false)
		if m.flags.asterisk {
			tokens = appendBeatTokens(tokens, beats, hands, sync, true)
		}
		jugglers = append(jugglers, JugglerTokens{Tokens: tokens})
	}
	period := 0
	if len(jugglers) > 0 {
		period = len(jugglers[0].Tokens)
	}
	return ParsedPattern{
		Valid:    true,
		Period:   period,
		Jugglers: jugglers,
	}
}

// appendBeatTokens renders one token per beat (plus a rest after each
// synchronous beat). swapHands renders the hands in reverse order,
// producing the hand-swapped repetition of an asterisk pattern.
func appendBeatTokens(tokens []BeatToken, beats [][][]generalThrow, hands int, sync, swapHands bool) []BeatToken {
	for _, beat := range beats {
		tokens = append(tokens, renderBeat(beat, hands, sync, swapHands))
		if sync {
			tokens = append(tokens, restToken())
		}
	}
	return tokens
}

// renderBeat renders the throws of a single juggler on a single beat,
// mirroring the notation produced by [MultiHandedSiteswap.String].
func renderBeat(beat [][]generalThrow, hands int, sync, swapHands bool) BeatToken {
	var sb strings.Builder
	heights := make([]Height, 0, 2)
	if sync {
		sb.WriteString("(")
	}
	written := 0
	for i := range hands {
		hand := i
		if swapHands {
			hand = hands - 1 - i
		}
		handThrows := beat[hand]
		if len(handThrows) == 0 {
			continue
		}
		if written > 0 {
			sb.WriteString(",")
		}
		if len(handThrows) > 1 {
			sb.WriteString("[")
		}
		for _, throw := range handThrows {
			sb.WriteString(throw.String())
			if throw.height > 0 {
				heights = append(heights, throw.height)
			}
		}
		if len(handThrows) > 1 {
			sb.WriteString("]")
		}
		written++
	}
	if sync {
		sb.WriteString(")")
	}
	return BeatToken{Text: sb.String(), Heights: heights, IsRest: written == 0}
}
