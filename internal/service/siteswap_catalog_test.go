package service

import (
	"context"
	"slices"
	"testing"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestAnalyseSiteswap(t *testing.T) {
	a, err := analyseSiteswap("[43]23")
	if err != nil {
		t.Fatal(err)
	}
	if !a.IsMultiplex || a.Multiplex != 2 || a.IsSync || a.IsPassing {
		t.Errorf("[43]23 kind = multiplex %v (%d), sync %v, passing %v", a.IsMultiplex, a.Multiplex, a.IsSync, a.IsPassing)
	}
	if !slices.Equal(a.Heights, []int32{2, 3, 4}) {
		t.Errorf("[43]23 heights = %v", a.Heights)
	}
	if a, _ := analyseSiteswap("<3p|3p>"); !a.IsPassing || a.Jugglers != 2 {
		t.Errorf("<3p|3p> passing %v, jugglers %d", a.IsPassing, a.Jugglers)
	}
	// One orbit per prop: two props share 5-1, one does the 3.
	if a, _ := analyseSiteswap("531"); !slices.Equal(a.Orbits, []string{"51", "3", "51"}) {
		t.Errorf("531 orbits = %v", a.Orbits)
	}
}

func TestTrickViewsCarrySiteswapFacts(t *testing.T) {
	q, pool := newTestDB(t)
	ctx := context.Background()
	owner := createTestUser(t, q)
	svc := NewTrickService(q, pool)
	siteswap := "(4x,2x)"
	trick, err := svc.Create(ctx, owner.ID, newTestUUID(t), TrickFields{Siteswap: siteswap})
	if err != nil {
		t.Fatal(err)
	}
	views, err := svc.Views(ctx, []dbgen.Trick{trick})
	if err != nil {
		t.Fatal(err)
	}
	p := views[0].Pattern
	if p == nil || !p.IsSync || p.IsMultiplex || p.Period != 1 || !slices.Equal(p.Heights, []int{2, 4}) {
		t.Fatalf("pattern of %s = %+v", siteswap, p)
	}

	// A row an older analysis filled is rewritten on refresh.
	if _, err := pool.Exec(ctx, "UPDATE siteswaps SET analysis_version = 0, heights = '{}' WHERE id = $1", trick.SiteswapID); err != nil {
		t.Fatal(err)
	}
	if n, err := RefreshSiteswapAnalyses(ctx, q); err != nil || n < 1 {
		t.Fatalf("refresh = %d, %v", n, err)
	}
	var version int
	var heights []int32
	if err := pool.QueryRow(ctx, "SELECT analysis_version, heights FROM siteswaps WHERE id = $1", trick.SiteswapID).Scan(&version, &heights); err != nil {
		t.Fatal(err)
	}
	if version != SiteswapAnalysisVersion || !slices.Equal(heights, []int32{2, 4}) {
		t.Errorf("after refresh: version %d, heights %v", version, heights)
	}
}
