package siteswap

import (
	"fmt"
	"strconv"
)

// Ladder is a pattern as its props throw it over some beats, the one model
// the ladder diagrams are drawn from, in text here and on the web: a hand
// is a row, a beat a column, and every throw of a prop a link between two
// of them. How it is drawn (one row or a row a hand, a line or a circle) is
// up to the viewer, so the model holds no layout.
//
// Hands are numbered by juggler: 2j is the right hand of juggler j, 2j+1
// the left. Several jugglers (passing) are more hands, nothing else.
type Ladder struct {
	Notation   string   `json:"notation" example:"531" doc:"The pattern as written"`
	Jugglers   int      `json:"jugglers" example:"1"`
	Props      int      `json:"props" example:"3"`
	Orbits     int      `json:"orbits" example:"2" doc:"How many site orbits there are, the Orbit of a throw counting from 0"`
	Period     int      `json:"period" example:"3" doc:"The pattern's period in beats (a sync pair takes two)"`
	Step       int      `json:"step" example:"1" doc:"Beats between the throws of a hand: 2 for a sync pattern, whose hands throw together on every other beat, else 1, where the two hands of a juggler take turns"`
	Unit       int      `json:"unit,omitempty" example:"3" doc:"Beats of the ladder a beat of the pattern takes, for a polyrhythm, whose hands throw on a finer grid: its heights and beats are on that grid. Absent for every other pattern, whose unit is 1"`
	Span       int      `json:"span" example:"6" doc:"Beats until the hands are back where they started"`
	FullPeriod int      `json:"full_period" example:"18" doc:"Beats until every prop is back in the slot it started in"`
	Beats      int      `json:"beats" example:"6" doc:"How many beats the throws cover. A throw can land after them"`
	Throws     []Flight `json:"throws" nullable:"false" doc:"Every throw in those beats, by beat then hand"`
	Incoming   []Flight `json:"incoming" nullable:"false" doc:"The throws made before beat 0 that are still in the air at it, at their negative beats: the pattern coming in from the left, for a diagram that shows it going on forever"`
	Entry      []Flight `json:"entry,omitempty" nullable:"false" doc:"For an excited solo pattern, the throws that lead into it from the ground state, at the negative beats before it, each with the prop it carries"`
}

// LadderLength is how long a ladder runs. Beats, when set, is that many
// beats; else Full is the full period; else Span is the span, one round of
// the hands; else it is Periods periods, one if unset.
type LadderLength struct {
	Beats   int
	Periods int
	Full    bool
	Span    bool
}

// ParseLadderLength reads how long a ladder runs from a repeat as the CLI
// and the API take it: "period" (or nothing), "span" for one round of the
// hands (the period, doubled when an odd one swaps them), "full" for the full
// period, or a number of periods. beats, when positive, is that many beats instead.
func ParseLadderLength(repeat string, beats int) (LadderLength, error) {
	if beats < 0 {
		return LadderLength{}, fmt.Errorf("beats cannot be negative, got %d", beats)
	}
	switch repeat {
	case "", "period":
		return LadderLength{Beats: beats}, nil
	case "full":
		return LadderLength{Beats: beats, Full: true}, nil
	case "span":
		return LadderLength{Beats: beats, Span: true}, nil
	}
	n, err := strconv.Atoi(repeat)
	if err != nil || n < 1 {
		return LadderLength{}, fmt.Errorf("repeat is period, full or a number of periods, not %q", repeat)
	}
	return LadderLength{Beats: beats, Periods: n}, nil
}

// ParseLadderText reads how a text ladder is drawn from the hands per juggler
// (0 for the default) and the colour mode (empty for none).
func ParseLadderText(hands int, color string) (LadderText, error) {
	if hands < 0 || hands > 2 {
		return LadderText{}, fmt.Errorf("hands is 1 or 2, got %d", hands)
	}
	mode := LadderColor(color)
	switch mode {
	case "", ColorNone:
		mode = ColorNone
	case ColorOrbit, ColorProp, ColorHeight:
	default:
		return LadderText{}, fmt.Errorf("color is orbit, prop, height or none, not %q", color)
	}
	return LadderText{Hands: hands, Color: mode}, nil
}

// NewLadder reads a notation into its ladder.
func NewLadder(notation string, length LadderLength) (*Ladder, error) {
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	if v != nil {
		p = v.pattern()
	}
	beats := length.Beats
	switch {
	case beats > 0:
	case length.Full:
		beats = p.fullPeriod()
	case length.Span:
		beats = p.span()
	case length.Periods > 0:
		beats = length.Periods * p.period
	default:
		beats = p.period
	}
	if beats > MaxLadderBeats {
		return nil, fmt.Errorf("a ladder of %d beats is too long, at most %d", beats, MaxLadderBeats)
	}
	_, cycles := p.siteOrbits()
	throws, incoming := p.flights(beats), p.incoming()
	if p.poly() {
		for _, fs := range [][]Flight{throws, incoming} {
			for i := range fs {
				fs[i].Label = formatValue(p.valueOf(fs[i].Height))
			}
		}
	}
	return &Ladder{
		Notation:   p.notationOr(notation),
		Jugglers:   p.jugglers(),
		Props:      p.props(),
		Orbits:     len(cycles),
		Period:     p.period,
		Step:       p.step,
		Unit:       p.unit,
		Span:       p.span(),
		FullPeriod: p.fullPeriod(),
		Beats:      beats,
		Throws:     throws,
		Incoming:   incoming,
		Entry:      p.entryFlights(),
	}, nil
}

// MaxLadderBeats bounds a ladder, as some patterns take very long to repeat.
const MaxLadderBeats = 2000

// notationOr is how the pattern was written, or else as it writes itself.
func (p *pattern) notationOr(fallback string) string {
	if p.notation != "" {
		return p.notation
	}
	if s := p.String(); s != "" {
		return s
	}
	return fallback
}
