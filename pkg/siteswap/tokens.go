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
	v, p, err := read(notation)
	if err != nil {
		return invalidPattern(err)
	}
	if v != nil {
		p = v.pattern()
	}
	jugglers := make([]JugglerTokens, 0, p.jugglers())
	for _, tokens := range p.beatTokens() {
		jugglers = append(jugglers, JugglerTokens{Tokens: tokens})
	}
	return ParsedPattern{
		Valid:    true,
		Period:   p.period,
		Jugglers: jugglers,
	}
}

// beatTokens writes the pattern out beat by beat, a row per juggler: what
// each beat throws, as String writes it, and a rest on the beat after a
// sync pair. An asterisk's mirrored half is spelled out.
func (p *pattern) beatTokens() [][]BeatToken {
	rows := make([][]BeatToken, p.jugglers())
	for j := range rows {
		rows[j] = make([]BeatToken, p.period)
		for t := range p.period {
			tok := BeatToken{Heights: []Height{}}
			if t%p.step == 0 {
				var sb strings.Builder
				p.writeBeat(&sb, t, j)
				tok.Text = sb.String()
				for _, throws := range p.throws[t][j*p.handsPer : (j+1)*p.handsPer] {
					for _, th := range throws {
						tok.Heights = append(tok.Heights, th.height)
					}
				}
			}
			tok.IsRest = len(tok.Heights) == 0
			rows[j][t] = tok
		}
	}
	return rows
}
