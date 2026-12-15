package recordsync

import (
	"encoding/json"
	"math"
	"os"
	"strings"
)

// What makes a siteswap popular enough to seed, and rated often enough for
// its difficulty to count.
const (
	seedMinJugglers = 10
	seedMinRatings  = 3
)

// SeedEntry is one popular siteswap as internal/builtin seeds it. It holds
// no people and no results.
type SeedEntry struct {
	Siteswap   string  `json:"siteswap"`
	Props      int     `json:"props"`
	Name       string  `json:"name,omitempty"` // only where the pattern has an established one
	Jugglers   int     `json:"jugglers"`
	Difficulty int     `json:"difficulty,omitempty"` // 1-10, the mean rounded
	Rating     float64 `json:"rating,omitempty"`     // the unrounded mean, to order by
	URL        string  `json:"url"`                  // the most attempted member's page
	Pages      []int   `json:"pages"`                // the pattern pages that are this siteswap
}

// established maps the site's name for a pattern to ours, with the prop
// count it goes without saying for.
var established = map[string]struct {
	name  string
	props int
}{
	"cascade":        {"Cascade", 3},
	"shower":         {"Shower", 3},
	"box":            {"Box", 3},
	"async fountain": {"Fountain", 4},
	"sync fountain":  {"Synchronous Fountain", 4},
	"wimpy":          {"Wimpy", 4},
	"sprung cascade": {"Sprung Cascade", 4},
}

var propWords = []string{
	"", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
}

// SeedEntries selects the popular groups, most jugglers first.
func SeedEntries(f File) []SeedEntry {
	byID := make(map[int]Pattern, len(f.Patterns))
	for _, p := range f.Patterns {
		byID[p.ID] = p
	}
	var out []SeedEntry
	for _, g := range f.Groups {
		if g.Jugglers < seedMinJugglers {
			continue
		}
		e := SeedEntry{Siteswap: g.Canonical, Props: g.Props, Jugglers: g.Jugglers, Pages: g.Members}
		var top Pattern
		ratings, sum := 0, 0.0
		for _, id := range g.Members {
			p := byID[id]
			if p.Jugglers > top.Jugglers {
				top = p
			}
			ratings += p.Ratings
			sum += p.Difficulty * float64(p.Ratings)
		}
		e.URL = top.URL
		base := strings.ToLower(mod0(top.Name))
		if w, ok := established[base]; ok {
			e.Name = w.name
			if g.Props != w.props && g.Props < len(propWords) {
				e.Name = propWords[g.Props] + " Ball " + w.name
			}
		}
		if ratings >= seedMinRatings {
			e.Rating = math.Round(sum/float64(ratings)*100) / 100
			e.Difficulty = min(max(int(math.Round(e.Rating)), 1), 10)
		}
		out = append(out, e)
	}
	return out
}

// WriteSeed saves the entries as indented JSON.
func WriteSeed(path string, entries []SeedEntry) error {
	b, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}
