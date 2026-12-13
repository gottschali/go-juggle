package recordsync

import (
	"os"
	"testing"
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
