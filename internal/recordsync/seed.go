package recordsync

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"slices"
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
	Siteswap string `json:"siteswap"`
	// Prop is the list the siteswap is popular on: balls, clubs or rings;
	// empty for balls.
	Prop       string  `json:"prop,omitempty"`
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
		e := SeedEntry{Siteswap: g.Canonical, Prop: g.Prop, Props: g.Props, Jugglers: g.Jugglers, Pages: g.Members}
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
		// The established names are of ball patterns.
		if w, ok := established[base]; ok && g.Prop == "" {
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

// WriteSeed saves the entries as indented JSON, replacing those of the
// same props in the file and keeping the others: the ball list and the
// club list are read in separate runs into one seed.
func WriteSeed(path string, entries []SeedEntry) error {
	if old, err := os.ReadFile(path); err == nil {
		var kept []SeedEntry
		if err := json.Unmarshal(old, &kept); err != nil {
			return fmt.Errorf("recordsync: read %s: %w", path, err)
		}
		written := map[string]bool{}
		for _, e := range entries {
			written[e.Prop] = true
		}
		kept = slices.DeleteFunc(kept, func(e SeedEntry) bool { return written[e.Prop] })
		entries = append(entries, kept...)
	}
	// Balls first, then by prop; each list stays most jugglers first.
	slices.SortStableFunc(entries, func(a, b SeedEntry) int { return strings.Compare(a.Prop, b.Prop) })
	b, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}
