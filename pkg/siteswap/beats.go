package siteswap

import "strings"

// BeatToken is a single beat of a pattern prepared for display and timing,
// e.g. by a metronome or animation that steps through the pattern beat by
// beat. Siteswap.Beats has one per beat juggled, a row per juggler.
type BeatToken struct {
	// Text is the display string for this beat, e.g. "5", "[43]", "(4,4)".
	// It is empty for the beat after a sync pair.
	Text string `json:"text" example:"(4,4)" doc:"The beat as written, e.g. 5, [43], (4,4); empty for the beat after a sync pair"`
	// Heights are the throw heights thrown on this beat (zero throws excluded).
	Heights []Height `json:"heights" nullable:"false" example:"[4,4]" doc:"The heights thrown on this beat, without zeros"`
	// IsRest is true for beats without any throw: a 0, or the implicit
	// empty beat following every synchronous beat.
	IsRest bool `json:"is_rest" example:"false" doc:"Whether nothing is thrown on this beat: a 0, or the beat after a sync pair"`
}

// beats writes the pattern out beat by beat, a row per juggler: what
// each beat throws, as String writes it, and a rest on the beat after a
// sync pair. An asterisk's mirrored half is spelled out.
func (p *pattern) beats() [][]BeatToken {
	rows := make([][]BeatToken, p.jugglers())
	for j := range rows {
		rows[j] = make([]BeatToken, p.period)
		for t := range p.period {
			tok := BeatToken{Heights: []Height{}}
			if p.poly() {
				// every grid beat a hand throws on, the written cycle on the
				// first: the two rhythms in time
				if t%p.step == 0 {
					var sb strings.Builder
					p.writePolyCycle(&sb, t)
					tok.Text = sb.String()
				}
				for _, throws := range p.throws[t] {
					for _, th := range throws {
						tok.Heights = append(tok.Heights, th.height)
					}
				}
			} else if t%p.step == 0 {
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
