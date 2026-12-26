package recordsync

import (
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"
)

func TestSplitName(t *testing.T) {
	for _, c := range []struct {
		name      string
		props     int
		note, mod string
	}{
		{"3 ball (4x,2x) shower", 3, "(4x,2x)", "shower"},
		{"3 ball (6x,0)* in reverse shoulder throws", 3, "(6x,0)*", "in reverse shoulder throws"},
		{"5 ball 97531", 5, "97531", ""},
		{"15 ball cascade", 15, "f", ""},
		{"3 ball reverse cascade", 3, "3", "reverse"},
		{"4 ball sync fountain", 4, "(4,4)", ""},
		{"3 ball shower", 3, "51", ""},
		{"3 ball boston mess", 3, "", "boston mess"},
		{"3 club cascade", 3, "3", ""},
		{"5 club 645", 5, "645", ""},
		{"4 ring async fountain in flats", 4, "4", "in flats"},
	} {
		props, note, mod := SplitName(c.name)
		if props != c.props || note != c.note || mod != c.mod {
			t.Errorf("SplitName(%q) = %d %q %q, want %d %q %q", c.name, props, note, mod, c.props, c.note, c.mod)
		}
	}
}

func TestParseResult(t *testing.T) {
	for in, want := range map[string][2]int{
		"17m 56s":         {1076, 0},
		"51c":             {0, 51},
		"13m 53s (1500c)": {833, 1500},
		"1h 2m 3s":        {3723, 0},
		"55s":             {55, 0},
	} {
		s, c := parseResult(in)
		if s != want[0] || c != want[1] {
			t.Errorf("parseResult(%q) = %d, %d; want %v", in, s, c, want)
		}
	}
}

func TestParsePage(t *testing.T) {
	b, err := os.ReadFile("testdata/pattern-1735.html")
	if err != nil {
		t.Fatal(err)
	}
	pg := ParsePage(b)
	if pg.Title != "3 ball (4,2)" || pg.Jugglers != 11 || len(pg.Rows) == 0 {
		t.Fatalf("page = %+v", pg)
	}
	if r := pg.Rows[0]; r.Rank != 1 || r.JugglerID == "" || r.Seconds == 0 {
		t.Errorf("first row = %+v", r)
	}
	if len(pg.JugglerIDs) != pg.Jugglers {
		t.Errorf("%d juggler ids, page says %d", len(pg.JugglerIDs), pg.Jugglers)
	}
}

func TestBuildAndGroups(t *testing.T) {
	a := Build(ListEntry{1, "3 ball (2x,4)(4,2x)"}, Page{Jugglers: 2, JugglerIDs: []string{"a", "b"}})
	b := Build(ListEntry{2, "3 ball (4,2x)(2x,4)"}, Page{Jugglers: 2, JugglerIDs: []string{"b", "c"}})
	c := Build(ListEntry{3, "3 ball (4,2x)* on the head"}, Page{Jugglers: 5, JugglerIDs: []string{"z"}})
	if a.Canonical != b.Canonical || c.Modifier != "on the head" {
		t.Fatalf("a=%+v b=%+v c=%+v", a, b, c)
	}
	g := Groups([]Pattern{a, b, c})
	if len(g) != 1 || g[0].Jugglers != 3 || len(g[0].Members) != 2 {
		t.Errorf("groups = %+v", g)
	}
}

func TestParsePageTiesAndSiteswap(t *testing.T) {
	row := func(rank, id, result string) string {
		return `<tr ><td>` + rank + `</td><td></td><td><a href="juggler_page?j=` + id + `">J</a></td><td>` + result + `</td><td>2026-01-01</td></tr>`
	}
	pg := ParsePage([]byte(`new SiteswapJS("animator-canvas", "b1519131", options);<table>` +
		row("1", "a", "90c") + row("=2", "b", "50c") + row("=2", "c", "50c") + `</table>`))
	if pg.Siteswap != "b1519131" || len(pg.Rows) != 3 || pg.Rows[2].Rank != 2 {
		t.Fatalf("page = %+v", pg)
	}
}

func TestBuildUsesPageSiteswap(t *testing.T) {
	for _, c := range []struct{ name, page, canonical, modifier string }{
		{"4 ball shower", "b1519131", "b1519131", ""},
		{"3 ball box", "(4,2x)*", "(4,2x)*", ""},
		{"3 ball mills mess", "3", "3", "mills mess"},
		{"3 ball 441", "3", "441", ""},
		{"3 ball boston mess", "", "", "boston mess"},
	} {
		p := Build(ListEntry{1, c.name}, Page{Siteswap: c.page})
		if p.Canonical != c.canonical || p.Modifier != c.modifier {
			t.Errorf("Build(%q, %q) = %q %q, want %q %q", c.name, c.page, p.Canonical, p.Modifier, c.canonical, c.modifier)
		}
	}
}

func TestLadder(t *testing.T) {
	l := ladder([]Record{
		{JugglerID: "a", Catches: 10}, {JugglerID: "a", Catches: 40},
		{JugglerID: "b", Catches: 20}, {JugglerID: "c", Catches: 30}, {JugglerID: "d", Catches: 50},
	})
	want := Steps{Jugglers: 4, P25: 20, Median: 30, P75: 40, Best: 50}
	if l.Seconds != nil || l.Catches == nil || *l.Catches != want {
		t.Errorf("ladder = %+v %+v", l.Catches, l.Seconds)
	}
}

func TestRefresh(t *testing.T) {
	page, err := os.ReadFile("testdata/pattern-1735.html")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := os.WriteFile(dir+"/pattern-1735.html", page, 0o600); err != nil {
		t.Fatal(err)
	}
	// Served from the cache, so nothing is fetched.
	f := &Fetcher{CacheDir: dir, MaxAge: time.Hour, BaseURL: "http://invalid.invalid"}
	got, err := Refresh(context.Background(), f, SeedEntry{Pages: []int{1735}})
	if err != nil {
		t.Fatal(err)
	}
	b := got.Seconds
	if b == nil || b.Jugglers == 0 || b.Best < b.Median || b.Juggler == "" || b.URL == "" {
		t.Errorf("seconds = %+v", b)
	}

	// A member page added since the seed has no records yet: the others
	// still count, and only no records anywhere is an error.
	empty := []byte("<html><body>No one has added a record for this pattern yet!</body></html>")
	if err := os.WriteFile(dir+"/pattern-2.html", empty, 0o600); err != nil {
		t.Fatal(err)
	}
	withEmpty, err := Refresh(context.Background(), f, SeedEntry{Pages: []int{1735, 2}})
	if err != nil || withEmpty.Seconds == nil || *withEmpty.Seconds != *b {
		t.Errorf("with an empty page: %+v, %v", withEmpty.Seconds, err)
	}
	if _, err := Refresh(context.Background(), f, SeedEntry{Pages: []int{2}}); err == nil {
		t.Error("no records on any page: want an error")
	}
}

// Clubs and balls of one siteswap are separate groups and seed entries,
// and a club run keeps the ball entries of the seed file.
func TestClubsBesideBalls(t *testing.T) {
	ids := func(ids ...string) Page { return Page{Jugglers: len(ids), JugglerIDs: ids} }
	balls := Build(ListEntry{1, "3 ball cascade"}, ids("a"))
	clubs := Build(ListEntry{2, "3 club cascade"}, ids("b"))
	if balls.Prop != "" || clubs.Prop != "clubs" || clubs.Canonical != "3" {
		t.Fatalf("balls=%+v clubs=%+v", balls, clubs)
	}
	g := Groups([]Pattern{balls, clubs})
	if len(g) != 2 {
		t.Fatalf("groups = %+v", g)
	}

	path := t.TempDir() + "/seed.json"
	ball := SeedEntry{Siteswap: "3", Props: 3, Name: "Cascade"}
	club := SeedEntry{Siteswap: "3", Prop: "clubs", Props: 3}
	if err := WriteSeed(path, []SeedEntry{ball}); err != nil {
		t.Fatal(err)
	}
	if err := WriteSeed(path, []SeedEntry{club}); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var got []SeedEntry
	if err := json.Unmarshal(b, &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Prop != "" || got[1].Prop != "clubs" {
		t.Errorf("seed = %+v, want the ball entry first, then the club one", got)
	}
}

func TestClubVariantsAreSeeded(t *testing.T) {
	var ids []string
	for i := range seedMinJugglers {
		ids = append(ids, string(rune('a'+i)))
	}
	page := Page{Jugglers: len(ids), JugglerIDs: ids, Difficulty: 2, Ratings: seedMinRatings}
	var ps []Pattern
	for i, name := range []string{
		"3 club cascade in doubles", "3 club reverse cascade in singles", "4 club 534 in flats", "5 ring cascade in pancakes",
		"3 club cascade in flat fronts", "3 club cascade in overheads", "3 club cascade in doubles isolated", "3 ball cascade in doubles",
	} {
		ps = append(ps, Build(ListEntry{i + 1, name}, page))
	}
	got := map[string]SeedEntry{}
	for _, e := range SeedEntries(File{Patterns: ps, Groups: Groups(ps)}) {
		got[e.Name] = e
	}
	if len(got) != 5 {
		t.Fatalf("seeded %+v, want the five the animator shows", got)
	}
	doubles := got["Cascade in doubles"].Animation
	if doubles == nil || doubles.Spin.Turns == nil || *doubles.Spin.Turns != 2 || got["Cascade in doubles"].Siteswap != "3" {
		t.Errorf("doubles = %+v", got["Cascade in doubles"])
	}
	// Two turns take a 3 thrown higher, from a hand that holds it shorter.
	if doubles.Tempo == nil || *doubles.Tempo >= defaultTempo || doubles.DwellPct == nil || *doubles.DwellPct >= 100*defaultDwell/2 {
		t.Errorf("doubles are paced %v %v, want slower and held shorter", doubles.Tempo, doubles.DwellPct)
	}
	if a := got["Reverse Cascade in singles"].Animation; a == nil || len(a.Modifiers) != 1 || *a.Spin.Turns != 1 || a.Tempo != nil || a.DwellPct != nil {
		t.Errorf("reverse cascade = %+v", a)
	}
	if a := got["534 in flats"].Animation; a == nil || a.Spin.Axis != nil {
		t.Errorf("flats = %+v", a)
	}
	// The hands scoop outward, the way the clubs turn.
	if a := got["Cascade in flat fronts"].Animation; a == nil || len(a.Modifiers) != 1 || a.Modifiers[0] != reverse {
		t.Errorf("flat fronts = %+v", a)
	}
	if a, ok := variantAnimation("rings", "in flat fronts"); !ok || len(a.Modifiers) != 1 || a.Modifiers[0] != reverse {
		t.Errorf("ring flat fronts = %+v", a)
	}
	if e := got["Cascade in pancakes"]; e.Prop != "rings" || e.Props != 5 {
		t.Errorf("pancakes = %+v", e)
	}
}
