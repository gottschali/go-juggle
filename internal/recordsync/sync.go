package recordsync

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gottschali/go-juggle/pkg/siteswap"
)

// Heuristics for the flags; the data keeps everything and only labels it.
const (
	longPeriod  = 8 // beats; longer ones are mostly one-off sequences
	fewJugglers = 3
)

// Pattern is one pattern of the site, with its records.
type Pattern struct {
	ID         int      `json:"id"`
	URL        string   `json:"url"`
	Name       string   `json:"name"` // as the site writes it
	Props      int      `json:"props"`
	Siteswap   string   `json:"siteswap,omitempty"`  // the notation in the name
	Canonical  string   `json:"canonical,omitempty"` // its canonical form, via pkg/siteswap
	Period     int      `json:"period,omitempty"`    // of the canonical form
	Modifier   string   `json:"modifier,omitempty"`  // text after the notation: "in reverse shoulder throws"
	Jugglers   int      `json:"jugglers"`
	Records    int      `json:"records"`
	Difficulty float64  `json:"difficulty,omitempty"`
	Ratings    int      `json:"ratings,omitempty"`
	AddedOn    string   `json:"added_on,omitempty"`
	Top        []Record `json:"top,omitempty"` // the best three
	JugglerIDs []string `json:"juggler_ids,omitempty"`
	Flags      []string `json:"flags,omitempty"`
}

// Group is every plain (modifier-free) site pattern that canonicalises to
// the same siteswap, so duplicate rotations count as one.
type Group struct {
	Props     int      `json:"props"`
	Canonical string   `json:"canonical"`
	Jugglers  int      `json:"jugglers"` // distinct across members
	Members   []int    `json:"members"`  // pattern ids
	Flags     []string `json:"flags,omitempty"`
}

// File is the JSON the scraper writes.
type File struct {
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
	Patterns  []Pattern `json:"patterns"`
	Groups    []Group   `json:"groups"`
}

var propsRe = regexp.MustCompile(`^(\d+) ball (.*)$`)

// SplitName splits "3 ball (4x,2x) shower" into the prop count, the longest
// leading part that is a siteswap, and the text after it.
func SplitName(name string) (props int, notation, modifier string) {
	m := propsRe.FindStringSubmatch(strings.TrimSpace(name))
	if m == nil {
		return 0, "", name
	}
	props, _ = strconv.Atoi(m[1])
	rest := m[2]
	words := strings.Fields(rest)
	for n := len(words); n >= 1; n-- {
		cand := strings.Join(words[:n], " ")
		if _, err := siteswap.New(cand); err == nil {
			return props, cand, strings.Join(words[n:], " ")
		}
	}
	return props, "", rest
}

// Build turns a parsed page into a Pattern.
func Build(e ListEntry, pg Page) Pattern {
	props, notation, mod := SplitName(e.Name)
	p := Pattern{
		ID: e.ID, URL: BaseURL + "/pattern?p=" + strconv.Itoa(e.ID), Name: e.Name, Props: props,
		Siteswap: notation, Modifier: mod, Jugglers: pg.Jugglers, Records: pg.Records,
		Difficulty: pg.Difficulty, Ratings: pg.Ratings, AddedOn: pg.AddedOn, JugglerIDs: pg.JugglerIDs,
	}
	if len(pg.Rows) > 3 {
		p.Top = pg.Rows[:3]
	} else {
		p.Top = pg.Rows
	}
	switch {
	case notation == "":
		p.Flags = append(p.Flags, "unparsed")
	default:
		s, _ := siteswap.New(notation)
		p.Canonical, p.Period = s.Normalized, s.Period
		if p.Canonical != strings.ReplaceAll(notation, " ", "") {
			p.Flags = append(p.Flags, "not_normalized")
		}
		if p.Period > longPeriod {
			p.Flags = append(p.Flags, "long_period")
		}
	}
	if mod != "" {
		p.Flags = append(p.Flags, "modifier")
	}
	if p.Jugglers < fewJugglers {
		p.Flags = append(p.Flags, "few_jugglers")
	}
	return p
}

// Groups merges plain patterns by canonical form.
func Groups(ps []Pattern) []Group {
	type key struct {
		props int
		c     string
	}
	idx := map[key]*Group{}
	ids := map[key]map[string]bool{}
	var order []key
	for _, p := range ps {
		if p.Canonical == "" || p.Modifier != "" {
			continue
		}
		k := key{p.Props, p.Canonical}
		g := idx[k]
		if g == nil {
			g = &Group{Props: p.Props, Canonical: p.Canonical}
			idx[k], ids[k] = g, map[string]bool{}
			order = append(order, k)
		}
		g.Members = append(g.Members, p.ID)
		for _, j := range p.JugglerIDs {
			ids[k][j] = true
		}
		for _, f := range p.Flags {
			if f == "long_period" && !contains(g.Flags, f) {
				g.Flags = append(g.Flags, f)
			}
		}
	}
	out := make([]Group, 0, len(order))
	for _, k := range order {
		g := idx[k]
		g.Jugglers = len(ids[k])
		if g.Jugglers < fewJugglers {
			g.Flags = append(g.Flags, "few_jugglers")
		}
		out = append(out, *g)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Jugglers != out[j].Jugglers {
			return out[i].Jugglers > out[j].Jugglers
		}
		return out[i].Canonical < out[j].Canonical
	})
	return out
}

func contains(s []string, v string) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// Options narrow a run; the zero value is the whole ball catalogue.
type Options struct {
	Props []int // only these prop counts; empty for all
	Limit int   // stop after N pages fetched or read (0 for all)
}

// Run lists the ball patterns, reads each pattern page (from cache when
// fresh) and returns the assembled file.
func Run(ctx context.Context, f *Fetcher, o Options, logf *log.Logger, checkpoint func(File)) (File, error) {
	listPage, err := f.BallList(ctx)
	if err != nil {
		return File{}, err
	}
	var entries []ListEntry
	for _, e := range ParseList(listPage) {
		n, _, _ := SplitName(e.Name)
		if len(o.Props) == 0 || containsInt(o.Props, n) {
			entries = append(entries, e)
		}
	}
	if o.Limit > 0 && len(entries) > o.Limit {
		entries = entries[:o.Limit]
	}
	out := File{Source: BaseURL, FetchedAt: time.Now().UTC()}
	for i, e := range entries {
		b, err := f.Page(ctx, e.ID)
		if err != nil {
			return out, fmt.Errorf("pattern %d: %w", e.ID, err)
		}
		out.Patterns = append(out.Patterns, Build(e, ParsePage(b)))
		if (i+1)%25 == 0 {
			logf.Printf("%d/%d", i+1, len(entries))
			if checkpoint != nil {
				c := out
				c.Groups = Groups(c.Patterns)
				checkpoint(c)
			}
		}
	}
	out.Groups = Groups(out.Patterns)
	return out, nil
}

func containsInt(s []int, v int) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// Write saves f as indented JSON.
func Write(path string, f File) error {
	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}
