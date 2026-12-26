package recordsync

import (
	"strings"

	"github.com/gottschali/go-juggle/internal/apiwire"
)

// Clubs and rings are split on the site by how they turn: there is no plain
// "3 club cascade", only one in singles, doubles, flats. Such a variant is a
// trick of its own (doc/adr/0011, section 8), told from its siteswap by the
// animation, so the seed takes the variants the animator can show. Others
// (overheads, lazies, isolated) stay a modifier, out of the groups.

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
	"flat fronts":     {Orient: "+x", Axis: new("z")},
}

// ringSpins are the site's words for how a ring turns.
var ringSpins = map[string]apiwire.PropSpin{
	"pancakes":    {Orient: "+y", Axis: new("x")},
	"flats":       {Orient: "+y"},
	"flat fronts": {Orient: "+z"},
}

func endOverEnd(turns float64) apiwire.PropSpin {
	return apiwire.PropSpin{Orient: "+z", Axis: new("x"), Turns: &turns}
}

func reversed(s apiwire.PropSpin) apiwire.PropSpin {
	s.Reverse = new(true)
	return s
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
	}
	return &a, true
}
