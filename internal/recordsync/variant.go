package recordsync

import (
	"math"
	"strings"

	"github.com/gottschali/go-juggle/internal/apiwire"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Clubs and rings are split on the site by how they turn: there is no plain
// "3 club cascade", only one in singles, doubles, flats. Such a variant is a
// trick of its own (doc/adr/0011, section 8), told from its siteswap by the
// animation, so the seed takes the variants the animator can show. Others
// (overheads, lazies, isolated) stay a modifier, out of the groups.

// flatFronts is a club or ring turned to face the front, the one spin with a throw of its own.
const flatFronts = "flat fronts"

// clubSpins are the site's words for how a club turns.
var clubSpins = map[string]apiwire.PropSpin{
	"halfs":           endOverEnd(0.5),
	"singles":         endOverEnd(1),
	"one and a halfs": endOverEnd(1.5),
	"doubles":         endOverEnd(2),
	"triples":         endOverEnd(3),
	"quads":           endOverEnd(4),
	"reverse singles": reversed(endOverEnd(1)),
	"reverse doubles": reversed(endOverEnd(2)),
	"reverse triples": reversed(endOverEnd(3)),
	"flats":           {Orient: "+z"},
	"helicopters":     {Orient: "+x", Axis: new("y")},
	flatFronts:        {Orient: "+x", Axis: new("z")},
}

// ringSpins are the site's words for how a ring turns.
var ringSpins = map[string]apiwire.PropSpin{
	"pancakes": {Orient: "+y", Axis: new("x")},
	"flats":    {Orient: "+y"},
	flatFronts: {Orient: "+z"},
}

func endOverEnd(turns float64) apiwire.PropSpin {
	return apiwire.PropSpin{Orient: "+z", Axis: new("x"), Turns: &turns}
}

func reversed(s apiwire.PropSpin) apiwire.PropSpin {
	s.Reverse = new(true)
	return s
}

// The animator's own pace (animatorDefaults.ts): beats per second, how many
// of them a hand holds a prop, and the slowest it goes.
const (
	defaultTempo = 4
	defaultDwell = 1.3
	minTempo     = 2
)

// A club turns about as fast whatever the throw, so more turns need more
// time in the air: a higher throw, which the hand makes with a shorter,
// faster stroke. At these, the hands of a 3 club cascade peak 40% faster in
// doubles than in singles, and 60% faster in triples.
const (
	turnsPerSecond = 2.7
	fastHold       = 0.25 // seconds a prop is held for such a throw
)

// setPace gives a pattern thrown with more turns than its throws have time
// for at the animator's own pace (a 3 in doubles) the pace that makes them.
func setPace(a *apiwire.TrickAnimation, notation string) {
	if a == nil || a.Spin == nil || a.Spin.Turns == nil {
		return
	}
	s, err := siteswap.New(notation)
	if err != nil {
		return
	}
	height := float64(s.MaxHeight)
	air := *a.Spin.Turns / turnsPerSecond
	if air <= (height-defaultDwell)/defaultTempo {
		return
	}
	// Rounded as the animator stores them: a tenth of a beat, a percent. A
	// hand throws every second beat.
	tempo := max(math.Round(height/(air+fastHold)*10)/10, minTempo)
	dwellPct := math.Round(fastHold * tempo / 2 * 100)
	a.DwellPct = &dwellPct
	if tempo != defaultTempo {
		a.Tempo = &tempo
	}
}

// variantAnimation is how a club or ring pattern with this modifier
// ("in doubles", "reverse in singles") is animated; false for a modifier the
// animator does not show, and for balls, whose variants are not seeded.
func variantAnimation(prop, modifier string) (*apiwire.TrickAnimation, bool) {
	spins := map[string]map[string]apiwire.PropSpin{"clubs": clubSpins, "rings": ringSpins}[prop]
	if spins == nil || modifier == "" {
		return nil, false
	}
	var a apiwire.TrickAnimation
	rest, isReverse := strings.CutPrefix(modifier, reverse)
	if isReverse {
		a.Modifiers = []string{reverse}
	}
	if rest = strings.TrimSpace(rest); rest != "" {
		how, ok := strings.CutPrefix(rest, "in ")
		spin, known := spins[how]
		if !ok || !known {
			return nil, false
		}
		a.Spin = &spin
		// A flat front, club or ring, is thrown from the outside, as a reverse
		// cascade is: a club turns the way a hand scooping outward does.
		if how == flatFronts && !isReverse {
			a.Modifiers = []string{reverse}
		}
	}
	return &a, true
}
