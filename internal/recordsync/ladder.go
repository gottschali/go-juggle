package recordsync

import (
	"regexp"
	"slices"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Steps summarises the jugglers' best results in one unit, as targets from
// attainable to the record.
type Steps struct {
	Jugglers int `json:"jugglers"`
	P25      int `json:"p25"`
	Median   int `json:"median"`
	P75      int `json:"p75"`
	Best     int `json:"best"`
}

// Ladder keeps catches and time apart: converting one into the other takes
// a guess at the juggler's speed. A table row has either or both.
type Ladder struct {
	Catches *Steps `json:"catches,omitempty"`
	Seconds *Steps `json:"seconds,omitempty"`
}

func ladder(rows []Record) Ladder {
	catches, seconds := map[string]int{}, map[string]int{}
	for _, r := range rows {
		if r.Catches > 0 {
			catches[r.JugglerID] = max(catches[r.JugglerID], r.Catches)
		}
		if r.Seconds > 0 {
			seconds[r.JugglerID] = max(seconds[r.JugglerID], r.Seconds)
		}
	}
	return Ladder{Catches: steps(catches), Seconds: steps(seconds)}
}

// steps takes nearest-rank quartiles, so every step is a result somebody
// actually got.
func steps(best map[string]int) *Steps {
	if len(best) == 0 {
		return nil
	}
	v := make([]int, 0, len(best))
	for _, x := range best {
		v = append(v, x)
	}
	slices.Sort(v)
	n := len(v)
	at := func(quarter int) int { return v[(quarter*n+3)/4-1] }
	return &Steps{Jugglers: n, P25: at(1), Median: at(2), P75: at(3), Best: v[n-1]}
}

// patternNames are the names whose siteswap says it all. Any other name
// without a notation is a way of throwing ("mills mess" is animated as 3),
// so it stays a modifier and out of the groups.
var patternNames = regexp.MustCompile(`(?i)^(box|wimpy|(inverted )?sprung cascade|sprung fountain|four tier shower|(one|two) high (one|two|three) low shower)$`)

func isPatternName(name string) bool { return patternNames.MatchString(name) }

// valid reports whether notation is a siteswap for that many props.
func valid(notation string, props int) bool {
	s, err := siteswap.New(notation)
	return err == nil && s.Props == props
}
