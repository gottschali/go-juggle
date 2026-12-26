// Package siteswap provides functionality related to juggling siteswaps.
// It includes methods for parsing, validating, and manipulating siteswap strings.
package siteswap

import (
	"fmt"
	"slices"
	"strings"
)

// Siteswap is the general siteswap representation.
// It should be suitable for all kind of siteswaps (simple, async, multiplex, multi-handed, passing).
type Siteswap struct {
	Flags              Flags         `json:"flags" doc:"Flags indicating the type of siteswap (multiplex, sync, passing, etc.)"`
	Notation           string        `json:"notation" example:"3" doc:"Siteswap notation"`
	Name               string        `json:"name" example:"5 ball half shower" doc:"Name of the siteswap pattern"`
	Rows               [][]string    `json:"rows,omitempty" example:"[[\"3B\",\"3\",\"3\"],[\"3A\",\"3\",\"3\"]]" doc:"For an async passing pattern, its juggler rows as passers write them: a row per juggler, A first, a throw per beat, a pass followed by the letter of the juggler who catches it. <3p33|3p33> is 3B 3 3 over 3A 3 3"`
	Valid              bool          `json:"valid" example:"true" doc:"Is the pattern valid"`
	Error              string        `json:"error,omitempty" example:"" doc:"Error message if invalid"`
	Props              int           `json:"props,omitempty" example:"3" doc:"Number of props"`
	Jugglers           int           `json:"jugglers,omitempty" example:"1" doc:"Number of jugglers"`
	Period             int           `json:"period,omitempty" example:"3" doc:"Period of the pattern"`
	MaxHeight          Height        `json:"max_height,omitempty" example:"5" doc:"Maximum height of throws (for a polyrhythm, its highest value rounded up)"`
	Polyrhythm         *Polyrhythm   `json:"polyrhythm,omitempty" doc:"The rhythm of a polyrhythmic pattern, ({4,4,4},{6,6}): reduced, faster hand first"`
	PolyrhythmNotation string        `json:"polyrhythm_notation,omitempty" example:"({4,4,4},{6,6})" doc:"A sync pattern that is a polyrhythm, written as one: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0) is ({4,4,4},{6,6})"`
	SyncNotation       string        `json:"sync_notation,omitempty" example:"(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)" doc:"A polyrhythm written in sync notation, on a grid of pairs fine enough for both hands"`
	Heights            []Height      `json:"heights,omitempty" example:"[1,4]" doc:"The distinct throw heights the pattern uses, ascending"`
	IsPrime            bool          `json:"is_prime,omitempty" example:"false" doc:"Is the pattern prime"`
	IsRepeated         bool          `json:"is_repeated,omitempty" example:"false" doc:"Is the pattern a shorter one repeated, e.g., 531531"`
	IsExcited          bool          `json:"is_excited,omitempty" example:"true" doc:"Is the pattern excited"`
	IsSingleOrbit      bool          `json:"is_single_orbit,omitempty" example:"true" doc:"Is the pattern a single orbit (monorb)"`
	IsScramblable      bool          `json:"is_scramble,omitempty" example:"false" doc:"Is each permutation of the pattern a valid siteswap"`
	States             []State       `json:"states,omitempty" example:"[\"000\",\"100\"]" doc:"List of states in the pattern, one per beat. A solo sync pattern has one per pair of throws, with a row per hand, left|right, counting the props landing on each coming pair (11|10); a passing pattern has none"`
	Normalized         string        `json:"normalized,omitempty" example:"441" doc:"Canonical form of the pattern: its shortest repeating block in canonical rotation, e.g., 441 for 144 and 531 for 531531"`
	IsNormalized       bool          `json:"is_normalized,omitempty" example:"false" doc:"Is the pattern written in its canonical form, however spelled: ({444},{66}) is ({4,4,4},{6,6}) without the commas, so it is; 144 and (4,2x)(2x,4), which is (4,2x)* written out, are not"`
	Entry              string        `json:"entry,omitempty" example:"5" doc:"Entry sequence for an excited siteswap, e.g., 5 for 561"`
	Exit               string        `json:"exit,omitempty" example:"3" doc:"Exit sequence for an excited siteswap, e.g., 3 for 561"`
	DirectStarts       []DirectStart `json:"direct_starts,omitempty" nullable:"false" doc:"Ways to begin a solo pattern without entry throws: how many props each hand holds, and the pattern from the beat it starts on. An excited pattern's most even first; a ground state pattern has the one from its ground state"`
	Composition        []string      `json:"composition,omitempty" doc:"Composition of the siteswap, if not prime"`
	SiteOrbits         []string      `json:"site_orbits,omitempty" example:"[\"51\",\"3\"]" doc:"The site orbits: the cycles of the landing permutation on the beats of one period, each as its throws starting from the highest, 51 and 3 for 531. A sync, passing or polyrhythmic pattern's orbit is the pattern with only its throws, the other hands empty: (4,0)(0,0), (0,2x)* and (0,0)(0,4) for (4,2x)*. A site orbit is notation only: several props can share one (741 has one for four props), and it knows nothing of hands"`
	Span               int           `json:"span,omitempty" example:"6" doc:"Beats until the pattern and the hands doing it are back where they started: the period in beats, doubled when an async pattern of odd period swaps its hands every time round"`
	FullPeriod         int           `json:"full_period,omitempty" example:"18" doc:"Beats until every prop is back in the slot it started in, hand included, so the pattern repeats physically. A multiple of the span. For a multiplex it depends on the order the props are matched to throws (see props.go)"`
	Difficulty         float64       `json:"difficulty,omitempty" example:"3.5" doc:"Difficulty heuristic of the pattern"`
	Multiplex          int           `json:"multiplex,omitempty" example:"0" doc:"Highest number of props thrown or caught at the same time (0 for none)"`
	Inverse            string        `json:"inverse,omitempty" example:"714" doc:"The inverse siteswap pattern, if applicable"`
	Dual               string        `json:"dual,omitempty" example:"633" doc:"For a solo async pattern of b props, its dual: each throw t replaced by 2b-t, read backwards, in canonical form. 633 for 552; 741 is its own. A multiplex catching m props at a time has each beat filled up to m throws with 0s and 2b/m-t in place of 2b-t: [41][42]1 for [43]23. None for a sync or passing pattern, nor when a throw is higher than 2b (2b/m)"`
	PassingInterface   string        `json:"passing_interface,omitempty" example:"pss" doc:"For a vanilla pattern of odd period, juggled four handed by two jugglers throwing in turn: whether each prop one juggler catches arrives as a pass (p) or a self (s), in its least rotation. Patterns sharing it are compatible"`
	Prechac            string        `json:"prechac,omitempty" example:"4.5p 3 3" doc:"For a vanilla pattern of odd period, the same juggled four handed by two jugglers throwing in turn, in Prechac notation: one juggler's throws, halved, p marking a pass. 966 is 4.5p 3 3"`
	PrechacWords       []string      `json:"prechac_words,omitempty" example:"[\"double pass\",\"self\",\"self\"]" doc:"The names jugglers give the throws of a Prechac pattern of two jugglers taking turns, in its order: double pass, self, self for 4.5p 3 3. A throw with no name is its number"`
	AsSiteswap         string        `json:"as_siteswap,omitempty" example:"966" doc:"For a pattern written in Prechac notation, the siteswap that writes it too: the vanilla one its jugglers take turns at (966 for 4.5p 3 3), or the passing one when they throw together (<4p3|34p> for 4p 3). None when they throw a fraction of a beat apart, which only Prechac notation writes"`
	Unsprung           string        `json:"unsprung,omitempty" example:"3" doc:"For a sync pattern that is a sprung one, the async pattern it is the sprung version of (3 for (6x,2x)*), with the usual extra prop 2x"`
	Slides             []string      `json:"slides,omitempty" nullable:"false" example:"[\"3\",\"51\"]" doc:"Canonical patterns made by sliding one hand a beat, between sync and async"`
	// Beats is the pattern beat by beat, for a metronome or an animation to
	// step through: the beats juggled, so a sync pair is followed by a rest
	// and an asterisk is spelled out.
	Beats [][]BeatToken `json:"beats,omitempty" nullable:"false" doc:"The pattern beat by beat, a row per juggler: each beat juggled, so a sync pair is followed by a rest beat and an asterisk is spelled out"`
	// CatchesPerPeriod is how many catches one round of the pattern makes,
	// to turn a count of rounds into catches.
	CatchesPerPeriod int `json:"catches_per_period,omitempty" example:"3" doc:"Catches in one period (round) of the pattern: every throw but gaps (0) and holds (2)"`
	// CatchesPerMinute is how fast the pattern runs, the rate that turns a
	// duration into a catch count and back. See rate.go for the model.
	CatchesPerMinute float64 `json:"catches_per_minute,omitempty" example:"160" doc:"Estimated catches per minute of the pattern, for converting between a duration and a catch count"`
}

// distinctHeights returns the heights in hs once each, ascending.
func distinctHeights(hs []Height) []Height {
	out := slices.Clone(hs)
	slices.Sort(out)
	return slices.Compact(out)
}

func (s *Siteswap) String() string {
	return s.Notation
}

// New creates a new Siteswap instance from a string representation.
// Its Slides are left to Slide, its DirectStarts to DirectStarts.
func New(notation string) (*Siteswap, error) {
	// Juggler rows are read as the passing pattern they write, and written
	// as one (ADR 0013).
	rows := looksLikeRows(notation)
	if rows {
		passing, err := passingFromRows(notation)
		if err != nil {
			return nil, err
		}
		notation = passing
	}
	if looksLikePrechac(notation) {
		p, err := readPrechac(notation)
		if err != nil {
			return nil, err
		}
		return p.dump(strings.Join(strings.Fields(notation), " "))
	}
	v, p, err := read(notation)
	if err != nil {
		return nil, err
	}
	var s *Siteswap
	if v == nil {
		if rows {
			p.notation = ""
		}
		s = p.dump()
	} else {
		p = v.pattern()
		s = v.dump(p, true)
	}
	return s, nil
}

// read parses and validates a notation: a VanillaSiteswap for plain
// vanilla notation, else its pattern.
func read(notation string) (*VanillaSiteswap, *pattern, error) {
	parsed, err := parse(notation)
	if err != nil {
		return nil, nil, err
	}
	if v, ok := parsed.vanilla(); ok {
		if err := v.Validate(); err != nil {
			return nil, nil, fmt.Errorf("invalid siteswap: %w", err)
		}
		return v, nil, nil
	}
	p, err := parsed.pattern()
	if err == nil {
		err = p.validate()
	}
	if err != nil {
		return nil, nil, fmt.Errorf("invalid siteswap: %w", err)
	}
	return nil, p, nil
}

// byNotation orders patterns by their notation, for results that come out
// of a search or a map in no order of their own.
func byNotation(a, b *Siteswap) int {
	return strings.Compare(a.Notation, b.Notation)
}
