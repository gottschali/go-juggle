package recordsync

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"regexp"
	"slices"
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
	ID   int    `json:"id"`
	URL  string `json:"url"`
	Name string `json:"name"` // as the site writes it
	// Prop is the list it is on, empty for balls.
	Prop       string   `json:"prop,omitempty"`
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
	Ladder
	JugglerIDs []string `json:"juggler_ids,omitempty"`
	Flags      []string `json:"flags,omitempty"`

	rows []Record // the whole table, for the group's ladder
}

// Group is every site pattern that canonicalises to the same siteswap, so
// duplicate rotations count as one: the plain ones, or those of one variant
// the animator shows (variant.go).
type Group struct {
	Prop      string `json:"prop,omitempty"`    // empty for balls
	Variant   string `json:"variant,omitempty"` // "in doubles", empty for plain
	Props     int    `json:"props"`
	Canonical string `json:"canonical"`
	Jugglers  int    `json:"jugglers"` // distinct across members
	Members   []int  `json:"members"`  // pattern ids
	Ladder
	Flags []string `json:"flags,omitempty"`
}

// File is the JSON the scraper writes.
type File struct {
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
	Patterns  []Pattern `json:"patterns"`
	Groups    []Group   `json:"groups"`
}

var propsRe = regexp.MustCompile(`^(\d+) (ball|club|ring) (.*)$`)

// propOf is the list a pattern name is on: "clubs" for "3 club cascade",
// empty for balls and for a name without a prop.
func propOf(name string) string {
	m := propsRe.FindStringSubmatch(strings.TrimSpace(name))
	if m == nil || m[2] == "ball" {
		return ""
	}
	return m[2] + "s"
}

// SplitName splits "3 ball (4x,2x) shower" (or "3 club ...", "3 ring ...")
// into the prop count, the longest
// leading part that is a siteswap, and the text after it.
func SplitName(name string) (props int, notation, modifier string) {
	m := propsRe.FindStringSubmatch(strings.TrimSpace(name))
	if m == nil {
		return 0, "", name
	}
	props, _ = strconv.Atoi(m[1])
	rest := m[3]
	words := strings.Fields(rest)
	for n := len(words); n >= 1; n-- {
		cand := strings.Join(words[:n], " ")
		if _, err := siteswap.New(cand); err == nil {
			return props, cand, strings.Join(words[n:], " ")
		}
	}
	if note, mod, ok := namedPattern(props, rest); ok {
		return props, note, mod
	}
	return props, "", rest
}

// reverse is the word for a pattern thrown over the top.
const reverse = "reverse"

// named maps the site's pattern names to siteswaps; a name that is a way of
// throwing (slams, shoulder throws) or a trick has no single siteswap and is
// left unparsed. Reverse variants share the siteswap and keep the word as
// their modifier.
var named = []struct {
	name, modifier string
	notation       func(n int) string
}{
	{"reverse cascade", reverse, height},
	{"async fountain", "", height},
	{"sync fountain", "", func(n int) string { return "(" + height(n) + "," + height(n) + ")" }},
	{"cascade", "", height},
	{"shower", "", func(n int) string { return height(2*n-1) + "1" }},
}

func height(h int) string {
	if h < 10 {
		return strconv.Itoa(h)
	}
	return string(rune('a' + h - 10))
}

func namedPattern(props int, rest string) (notation, modifier string, ok bool) {
	lower := strings.ToLower(rest)
	for _, nm := range named {
		after, found := strings.CutPrefix(lower, nm.name)
		if !found || (after != "" && after[0] != ' ') {
			continue
		}
		note := nm.notation(props)
		if _, err := siteswap.New(note); err != nil {
			return "", "", false
		}
		mod := strings.TrimSpace(nm.modifier + " " + strings.TrimSpace(rest[len(nm.name):]))
		return note, strings.TrimSpace(mod), true
	}
	return "", "", false
}

// Build turns a parsed page into a Pattern.
func Build(e ListEntry, pg Page) Pattern {
	props, notation, mod := SplitName(e.Name)
	named, fromPage := false, false
	if _, _, ok := namedPattern(props, mod0(e.Name)); ok {
		named = true
	}
	// The page's siteswap beats a guess from a name: a "shower" may be a
	// longer variant than 51. A name that spells out its siteswap stands.
	if (named || notation == "") && valid(pg.Siteswap, props) {
		notation, fromPage = pg.Siteswap, true
		if !named && isPatternName(mod) {
			mod = ""
		}
	}
	p := Pattern{
		ID: e.ID, URL: BaseURL + "/pattern?p=" + strconv.Itoa(e.ID), Name: e.Name, Prop: propOf(e.Name), Props: props,
		Siteswap: notation, Modifier: mod, Jugglers: pg.Jugglers, Records: pg.Records,
		Difficulty: pg.Difficulty, Ratings: pg.Ratings, AddedOn: pg.AddedOn, JugglerIDs: pg.JugglerIDs,
	}
	if len(pg.Rows) > 3 {
		p.Top = pg.Rows[:3]
	} else {
		p.Top = pg.Rows
	}
	p.rows, p.Ladder = pg.Rows, ladder(pg.Rows)
	switch notation {
	case "":
		p.Flags = append(p.Flags, "unparsed")
	default:
		s, _ := siteswap.New(notation)
		p.Canonical, p.Period = s.Normalized, s.Period
		if fromPage {
			p.Flags = append(p.Flags, "page_siteswap")
		}
		if named {
			p.Flags = append(p.Flags, "named")
		} else if p.Canonical != strings.ReplaceAll(notation, " ", "") {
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

// Groups merges patterns by canonical form and variant.
func Groups(ps []Pattern) []Group {
	type key struct {
		prop    string
		props   int
		c       string
		variant string
	}
	idx := map[key]*Group{}
	ids := map[key]map[string]bool{}
	rows := map[key][]Record{}
	var order []key
	for _, p := range ps {
		if p.Canonical == "" {
			continue
		}
		if p.Modifier != "" {
			if _, ok := variantAnimation(p.Prop, p.Modifier); !ok {
				continue
			}
		}
		k := key{p.Prop, p.Props, p.Canonical, p.Modifier}
		g := idx[k]
		if g == nil {
			g = &Group{Prop: p.Prop, Variant: p.Modifier, Props: p.Props, Canonical: p.Canonical}
			idx[k], ids[k] = g, map[string]bool{}
			order = append(order, k)
		}
		g.Members = append(g.Members, p.ID)
		rows[k] = append(rows[k], p.rows...)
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
		g.Ladder = ladder(rows[k])
		if g.Jugglers < fewJugglers {
			g.Flags = append(g.Flags, "few_jugglers")
		}
		out = append(out, *g)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Jugglers != out[j].Jugglers {
			return out[i].Jugglers > out[j].Jugglers
		}
		if out[i].Canonical != out[j].Canonical {
			return out[i].Canonical < out[j].Canonical
		}
		return out[i].Variant < out[j].Variant
	})
	return out
}

func contains(s []string, v string) bool {
	return slices.Contains(s, v)
}

// Options narrow a run; the zero value is the whole ball catalogue.
type Options struct {
	Kind  Kind  // the list to read; the zero value is balls
	Props []int // only these prop counts; empty for all
	Limit int   // stop after N pages fetched or read (0 for all)
}

// Run lists the patterns of a kind, reads each pattern page (from cache
// when fresh) and returns the assembled file.
func Run(ctx context.Context, f *Fetcher, o Options, logf *log.Logger, checkpoint func(File)) (File, error) {
	if o.Kind == (Kind{}) {
		o.Kind = Kinds[0]
	}
	listPage, err := f.List(ctx, o.Kind)
	if err != nil {
		return File{}, err
	}
	var entries []ListEntry
	for _, e := range ParseList(listPage) {
		n, _, _ := SplitName(e.Name)
		// Lines without a prop count are challenges ("Most catches in 1
		// minute of ..."), not patterns.
		if n > 0 && (len(o.Props) == 0 || containsInt(o.Props, n)) {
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
	return slices.Contains(s, v)
}

// Write saves f as indented JSON.
func Write(path string, f File) error {
	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}

// mod0 is a pattern name without its "N ball " prefix.
func mod0(name string) string {
	if m := propsRe.FindStringSubmatch(strings.TrimSpace(name)); m != nil {
		return m[3]
	}
	return name
}
